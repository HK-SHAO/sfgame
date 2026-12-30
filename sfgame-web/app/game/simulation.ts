import type { FluidConfig, WasmFluid } from '../sim/fluid.ts'
import { createFluid } from '../sim/fluid.ts'
import { terrainDims, terrainFromField, projectOut, surfaceY, FLUID_MARGIN, type Terrain } from '../sim/terrain.ts'
import { bakeSdf } from './sdf.ts'
import { COORD_DECIMALS, snapCoord } from './state.ts'
import type { EngineHandle } from '../wasm/engine.ts'
import { fanDirection } from './rules.ts'
import { createBody, stepBody, type Body } from '../sim/bodies.ts'
import { GOAL_LIFT, type SourceKind } from '../sim/types.ts'
import { totalPenaltySeconds, GROUNDED_ALT } from './timer.ts'
import type { FanDef, HudState, LevelDef, Source, SourcePlacement } from './types.ts'

const HEAT_RATE = 10

// 强浮力配强阻尼，气流近乎层流：落点偏 1 单位，11 秒后航线平均差约 1.1（阻尼 0.997 时为 1.8）。
// 玩家感到的是“差一点就更近一点”，而不是全凭运气
const FLUID_TUNING: Omit<FluidConfig, 'nx' | 'ny' | 'cell' | 'margin'> = {
  buoyancy: 8,
  tMax: 9,
  sourceRadius: 4.2,
  velDamping: 0.97,
  tDamping: 0.99,
  iterations: 12,
}

const FAN_RADIUS = 4
// 补偿阻尼损耗，使 power 约等于扇前稳态风速
const FAN_THRUST = 6

const MIN_SOURCE_GAP = 3.2
const GROUND_PLACE_MARGIN = 0.6
const GROUND_SNAP_LIFT = 0.7
const TOP_BAND = 3
// 记录网格的半格：坐标都钉在网格上，差非 0 即 ≥ 1 格
const URL_PRECISION_TOLERANCE = 10 ** -COORD_DECIMALS / 2

const SWAY_GAIN = 0.09
const SWAY_MAX_FRAC = 0.25
const SWAY_K = 14
const SWAY_DAMP = 2.2
const BALLOON_HIT_PAD = 0.6
const BURST_KICK = 9

const FEATHER_R = 2.6
const RING_R = 3
// 须大于出生偏移（≤ 20）与抛物线回旋余量
const LOST_X = 26
const LOST_TOP = 34
const LOST_BOTTOM = 10
const LOST_AFTER = 1.2

export interface BalloonState {
  x: number
  y: number
  r: number
  alive: boolean
  ox: number
  oy: number
  vx: number
  vy: number
}

export class LevelSimulation {
  readonly level: LevelDef
  readonly terrain: Terrain
  readonly fluid: WasmFluid
  readonly plane: Body
  readonly fixedSources: Source[]
  readonly fans: FanDef[]
  readonly unlimited: boolean
  sources: Source[] = []
  phase: 'playing' | 'won' = 'playing'
  time = 0
  groundedTime = 0
  visited: boolean[]
  visitedCount = 0
  readonly goalsNow: number[] = []
  readonly balloons: BalloonState[]
  poppedCount = 0
  readonly poppedNow: number[] = []
  readonly feathers: boolean[]
  featherCount = 0
  readonly ringInside: boolean[]
  readonly ringNow: number[] = []
  readonly featherNow: number[] = []
  private lostFor = 0
  readonly balloonGate: boolean
  revealed = true
  paused = false
  readonly goalAnchorY: number[]

  private nextId = 1
  private usedHot = 0
  private usedCold = 0
  private spawnY: number
  private spawnVx: number
  private spawnVy: number

  constructor(level: LevelDef, engine?: EngineHandle, opts: { unlimited?: boolean } = {}) {
    this.level = level
    this.unlimited = opts.unlimited ?? false
    const { h, cell } = level.world
    const dims = terrainDims(level.world, cell)
    this.terrain = terrainFromField(
      bakeSdf(level.json.terrain.sdf, dims.nx, dims.ny, dims.origin, cell, level.sdf),
      dims,
      cell,
    )
    this.fluid = createFluid(
      {
        nx: this.terrain.nx,
        ny: this.terrain.ny,
        cell,
        margin: FLUID_MARGIN,
        ...FLUID_TUNING,
      },
      engine,
    )
    this.fluid.setTerrain(this.terrain)
    this.applyAmbient(0)
    this.visited = level.goals.map(() => false)
    this.goalAnchorY = level.goals.map((g) => g.y ?? surfaceY(this.terrain, g.x, h))
    // 负 id：与玩家源隔开
    this.fixedSources = level.fixed.map((f, i) => ({
      id: -i - 1,
      kind: f.kind,
      x: f.x,
      y: f.y,
      power: f.power,
    }))
    this.fans = level.fans
    this.feathers = level.feathers.map(() => false)
    this.ringInside = level.rings.map(() => false)
    this.balloonGate = level.balloonGate === true
    this.revealed = !this.balloonGate
    this.balloons = level.balloons.map((b) => ({ x: b.x, y: b.y, r: b.r, alive: true, ox: 0, oy: 0, vx: 0, vy: 0 }))
    // 质点静息即地表本身：默认出生贴地，带初速的关卡显式给 y
    this.spawnY = level.spawn.y ?? surfaceY(this.terrain, level.spawn.x, h)
    this.spawnVx = level.spawn.vx ?? 0
    this.spawnVy = level.spawn.vy ?? 0
    this.plane = createBody(level.spawn.x, this.spawnY)
    this.resetPlane()
  }

  get hotLeft() {
    return this.unlimited ? Infinity : this.level.budget.hot - this.usedHot
  }

  get coldLeft() {
    return this.unlimited ? Infinity : this.level.budget.cold - this.usedCold
  }

  private charge(kind: SourceKind, delta: number) {
    if (kind === 'hot') this.usedHot += delta
    else this.usedCold += delta
  }

  hudState(): HudState {
    return {
      phase: this.phase,
      hotLeft: this.hotLeft,
      coldLeft: this.coldLeft,
      time: this.time,
      extra: totalPenaltySeconds(this.sources.length, this.groundedTime),
      sources: this.sources.length,
      feathers: this.featherCount,
      paused: this.paused,
    }
  }

  private resetPlane() {
    this.plane.x = this.level.spawn.x
    this.plane.y = this.spawnY
    this.plane.vx = this.spawnVx
    this.plane.vy = this.spawnVy
  }

  restart() {
    this.fluid.clear()
    this.phase = 'playing'
    this.time = 0
    this.groundedTime = 0
    this.visited.fill(false)
    this.visitedCount = 0
    this.goalsNow.length = 0
    this.resetBalloons()
    this.resetPickups()
    this.paused = false
    this.resetPlane()
  }

  setPaused(paused: boolean) {
    this.paused = paused
  }

  resumePlay() {
    this.phase = 'playing'
    this.visited.fill(false)
    this.visitedCount = 0
    this.goalsNow.length = 0
    this.resetBalloons()
    this.resetPickups()
    this.setPaused(false)
  }

  private resetPickups() {
    this.feathers.fill(false)
    this.featherCount = 0
    this.featherNow.length = 0
    this.ringInside.fill(false)
    this.ringNow.length = 0
    this.lostFor = 0
  }

  get lost(): boolean {
    return this.lostFor > LOST_AFTER
  }

  private resetBalloons() {
    for (const b of this.balloons) {
      b.alive = true
      b.ox = 0
      b.oy = 0
      b.vx = 0
      b.vy = 0
    }
    this.poppedCount = 0
    this.poppedNow.length = 0
    this.revealed = !this.balloonGate
  }

  canPlaceAt(x: number, y: number): boolean {
    const { w, h } = this.level.world
    // 小世界按比例收缩：与贴地净空之和恒小于 h，不会整图不可放
    if (!Number.isFinite(x) || !Number.isFinite(y) || y > h) return false
    if (x < 0.5 || x > w - 0.5 || y < Math.min(TOP_BAND, h / 6)) return false
    if (this.terrain.sample(x, y) < GROUND_PLACE_MARGIN) return false
    for (const s of this.sources) {
      if (Math.sqrt((s.x - x) * (s.x - x) + (s.y - y) * (s.y - y)) < MIN_SOURCE_GAP) return false
    }
    return true
  }

  placeSource(x: number, y: number, kind: SourceKind, force = false): Source | null {
    if (
      !Number.isFinite(x) ||
      !Number.isFinite(y) ||
      x < 0 ||
      x > this.level.world.w ||
      y < 0 ||
      y > this.level.world.h
    )
      return null
    if (!force && this.phase !== 'playing') return null
    if (!this.unlimited && (kind === 'hot' ? this.hotLeft <= 0 : this.coldLeft <= 0)) return null
    // 点进山体时沿法向推出：在脚下放源是核心操作，不应拒绝
    // 已钉值的落点只检查净空。重复投影会把斜坡上的合法坐标再推远 0.01。
    const restored =
      force && snapCoord(x) === x && snapCoord(y) === y && this.terrain.sample(x, y) >= GROUND_PLACE_MARGIN
    const p = restored ? { x, y } : projectOut(this.terrain, x, y, GROUND_SNAP_LIFT)
    // 钉到 URL 精度：流场混沌，恢复出的坐标须与现场逐位相同
    const px = snapCoord(p.x)
    const py = snapCoord(p.y)
    if (!this.canPlaceAt(px, py)) return null
    const source: Source = { id: this.nextId++, kind, x: px, y: py }
    this.sources.push(source)
    this.charge(kind, 1)
    return source
  }

  removeSource(id: number): boolean {
    const i = this.sources.findIndex((s) => s.id === id)
    if (i < 0) return false
    const s = this.sources[i]
    this.sources.splice(i, 1)
    this.charge(s.kind, -1)
    return true
  }

  // 按差异收敛：存活源保留原 id，不重播生长动画
  applySources(target: SourcePlacement[]): void {
    const match = (a: Source, b: SourcePlacement) =>
      a.kind === b.kind &&
      Math.abs(a.x - b.x) < URL_PRECISION_TOLERANCE &&
      Math.abs(a.y - b.y) < URL_PRECISION_TOLERANCE
    const stale = this.sources.filter((s) => !target.some((t) => match(s, t)))
    for (const s of stale) this.removeSource(s.id)
    // 热量逐源累加，撤销删除时也须还原源顺序。
    const order = new Map<Source, number>()
    for (const t of target) {
      const source = this.sources.find((s) => match(s, t)) ?? this.placeSource(t.x, t.y, t.kind, true)
      if (source && !order.has(source)) order.set(source, order.size)
    }
    this.sources.sort((a, b) => order.get(a)! - order.get(b)!)
  }

  step(dt: number) {
    if (this.paused || this.phase === 'won') return
    // time 先于 checkGoals 递增：won 冻结时展示的即为通关时刻
    this.time += dt
    this.applyAmbient(this.time)
    this.stepAir(dt)
    stepBody(this.plane, this.fluid, dt, this.terrain)
    if (this.terrain.sample(this.plane.x, this.plane.y) < GROUNDED_ALT) this.groundedTime += dt
    this.stepBalloons(dt)
    this.stepRings()
    this.stepFeathers()
    this.checkGoals()
    const { w, h } = this.level.world
    const { x, y } = this.plane
    this.lostFor = x < -LOST_X || x > w + LOST_X || y < -LOST_TOP || y > h + LOST_BOTTOM ? this.lostFor + dt : 0
  }

  stepAfterglow(dt: number) {
    if (this.phase === 'won' && !this.paused) this.stepAir(dt)
  }

  private stepAir(dt: number) {
    const rate = HEAT_RATE * dt
    for (const s of this.sources) {
      this.fluid.addHeat(s.x, s.y, s.kind === 'hot' ? rate : -rate)
    }
    for (const s of this.fixedSources) {
      this.fluid.addHeat(s.x, s.y, (s.kind === 'hot' ? rate : -rate) * (s.power ?? 1))
    }
    for (const f of this.fans) {
      const dir = fanDirection(f, this.time)
      this.fluid.addForce(f.x, f.y, Math.cos(dir), Math.sin(dir), f.power * FAN_THRUST * dt, FAN_RADIUS)
    }
    this.fluid.step(dt)
  }

  private stepRings() {
    this.ringNow.length = 0
    const p = this.plane
    for (let i = 0; i < this.level.rings.length; i++) {
      const r = this.level.rings[i]
      const dx = p.x - r.x
      const dy = p.y - r.y
      const inside = dx * dx + dy * dy < RING_R * RING_R
      if (inside && !this.ringInside[i]) {
        // 重定向而非叠加：从哪边进环，出口都一致，玩家可预判
        p.vx = Math.cos(r.dir) * r.power
        p.vy = Math.sin(r.dir) * r.power
        this.ringNow.push(i)
      }
      this.ringInside[i] = inside
    }
  }

  private stepFeathers() {
    this.featherNow.length = 0
    const p = this.plane
    for (let i = 0; i < this.level.feathers.length; i++) {
      if (this.feathers[i]) continue
      const f = this.level.feathers[i]
      const dx = p.x - f.x
      const dy = p.y - f.y
      if (dx * dx + dy * dy >= FEATHER_R * FEATHER_R) continue
      this.feathers[i] = true
      this.featherCount++
      this.featherNow.push(i)
    }
  }

  // 半隐式欧拉在固定步长下稳定（K·dt² ≪ 1）
  private stepBalloons(dt: number) {
    this.poppedNow.length = 0
    const p = this.plane
    const air = LevelSimulation.tmpAir
    for (let i = 0; i < this.balloons.length; i++) {
      const b = this.balloons[i]
      if (!b.alive) continue
      const bx = b.x + b.ox
      const by = b.y + b.oy
      this.fluid.sampleVelocity(bx, by, air)
      const maxSway = b.r * SWAY_MAX_FRAC
      let tx = air.x * SWAY_GAIN
      let ty = air.y * SWAY_GAIN
      const tm = Math.sqrt(tx * tx + ty * ty)
      if (tm > maxSway) {
        tx = (tx / tm) * maxSway
        ty = (ty / tm) * maxSway
      }
      b.vx += ((tx - b.ox) * SWAY_K - b.vx * SWAY_DAMP) * dt
      b.vy += ((ty - b.oy) * SWAY_K - b.vy * SWAY_DAMP) * dt
      b.ox += b.vx * dt
      b.oy += b.vy * dt
      const dx = p.x - bx
      const dy = p.y - by
      const d = Math.sqrt(dx * dx + dy * dy)
      if (d >= b.r + BALLOON_HIT_PAD) continue
      b.alive = false
      this.poppedCount++
      this.poppedNow.push(i)
      const inv = d > 1e-4 ? 1 / d : 0
      p.vx += (d > 1e-4 ? dx * inv : 0) * BURST_KICK
      p.vy += (d > 1e-4 ? dy * inv : -1) * BURST_KICK
    }
    if (!this.revealed && this.poppedCount >= this.balloons.length) {
      this.revealed = true
    }
  }

  private static tmpAir = { x: 0, y: 0 }

  private lastAmbX = NaN
  private lastAmbY = NaN
  private lastAmbT = NaN
  private applyAmbient(t: number) {
    const a = this.level.ambient
    let ax = a?.x ?? 0
    let ay = a?.y ?? 0
    const tide = a?.tide
    if (tide) {
      const ph = (Math.PI * 2 * t) / tide.period + (tide.phase ?? 0)
      ax += (tide.ampX ?? 0) * Math.sin(ph)
      ay += (tide.ampY ?? 0) * Math.sin(ph)
    }
    const temp = a?.temp ?? 0
    if (ax === this.lastAmbX && ay === this.lastAmbY && temp === this.lastAmbT) return
    this.lastAmbX = ax
    this.lastAmbY = ay
    this.lastAmbT = temp
    this.fluid.setAmbient(ax, ay, temp)
  }

  private checkGoals() {
    this.goalsNow.length = 0
    if (!this.revealed) return
    let changed = false
    for (let i = 0; i < this.level.goals.length; i++) {
      if (this.visited[i]) continue
      const g = this.level.goals[i]
      const gy = this.goalAnchorY[i] - GOAL_LIFT
      // 不用 Math.hypot：跨引擎末位不一致
      const dx = this.plane.x - g.x
      const dy = this.plane.y - gy
      const dist = Math.sqrt(dx * dx + dy * dy)
      if (!Number.isFinite(dist) || dist >= g.r) continue
      this.goalsNow.push(i)
      this.visited[i] = true
      this.visitedCount++
      changed = true
    }
    if (changed && this.visitedCount >= this.level.goals.length) this.phase = 'won'
  }
}
