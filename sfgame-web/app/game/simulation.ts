import type { FluidConfig, FluidLike } from '../sim/fluid.ts'
import { createFluid } from '../sim/fluid.ts'
import { terrainDims, terrainFromField, projectOut, surfaceY, FLUID_MARGIN, type Terrain } from '../sim/terrain.ts'
import { bakeSdf } from './sdf.ts'
import { COORD_DECIMALS, snapCoord } from './state.ts'
import type { EngineHandle } from '../wasm/engine.ts'
import { createBody, stepBody, type Body } from '../sim/bodies.ts'
import { GOAL_LIFT, type SourceKind } from '../sim/types.ts'
import { totalPenaltySeconds, GROUNDED_ALT } from './timer.ts'
import type { FanDef, HudState, LevelDef, Source, SourcePlacement } from './types.ts'

// 源加热速率（宿主按 dt 缩放后传入 addHeat）：内核不消费，留在 JS 步进流水线
const HEAT_RATE = 10

const FLUID_TUNING: Omit<FluidConfig, 'nx' | 'ny' | 'cell' | 'margin'> = {
  buoyancy: 2.0,
  tMax: 9,
  sourceRadius: 3.4,
  velDamping: 0.997,
  tDamping: 0.99,
  iterations: 12,
}

// FLUID_MARGIN 定义在 terrain.ts（与 terrainDims 同源）：流体域 = 地图外扩边距

// 风扇注入半径（世界单位）：与源半径同量级，圆域内速度以 falloff 注入
const FAN_RADIUS = 3.0

const MIN_SOURCE_GAP = 3.2
const SOURCE_HIT_RADIUS = 3.0
const GROUND_PLACE_MARGIN = 0.6
const GROUND_SNAP_LIFT = 0.7
// 顶部禁带上限（世界单位）：常规世界取 3，小世界按 h/6 收缩，见 canPlaceAt
const TOP_BAND = 3
// URL 位置匹配容差 = 记录网格半格：恢复与现场坐标同钉在 snapCoord 网格上，差非 0 即 ≥1 格
const URL_PRECISION_TOLERANCE = 10 ** -COORD_DECIMALS / 2

// ---- 气球（锚定障碍）----
// 风摆弹簧：目标偏移 = 当地风×GAIN 限制在半径比例内，欠阻尼弹簧回归锚点（微风即可见摆，不拖泥）
const SWAY_GAIN = 0.09
const SWAY_MAX_FRAC = 0.25
const SWAY_K = 14
const SWAY_DAMP = 2.2
// 飞机质点碰撞附加半径（机身尺度近似）：命中宽容度，撞感不挫败
const BALLOON_HIT_PAD = 0.6
// 爆气反推冲量（速度增量）：把飞机弹开让路（障碍语义），不是发射器
const BURST_KICK = 9

// 气球运行时态：锚点 + 风摆偏移/速度 + 存活与爆炸时刻，随 restart 复位
export interface BalloonState {
  x: number
  y: number
  r: number
  alive: boolean
  poppedAt: number
  ox: number
  oy: number
  vx: number
  vy: number
}

// 胜负语义：进入抵达圆（与渲染虚线圆一致）即算抵达，贴地滑入同样计数、顺序不限；过关瞬间与显式暂停都冻结物理与时钟
export class LevelSimulation {
  readonly level: LevelDef
  // 烘焙地形场（单一事实源）：流体掩码/飞机碰撞/放源吸附/粒子/渲染全部采样它
  readonly terrain: Terrain
  readonly fluid: FluidLike
  readonly plane: Body
  // 关卡自带的固定源：玩家不可移除、不计预算（独立数组，hitSource 天然不命中）
  readonly fixedSources: Source[]
  readonly fans: FanDef[]
  // 道具不限量：仅 dev 模式注入（controller 传 opts.unlimited），产品路径恒 false
  readonly unlimited: boolean
  sources: Source[] = []
  phase: 'playing' | 'won' = 'playing'
  time = 0
  // 贴地累计秒数（离地 <1，与求解器 groundTime 同口径）：罚时 = 源罚 + 贴地罚，随物理时间实时累计
  groundedTime = 0
  visited: boolean[]
  visitedCount = 0
  // 气球运行时态（与 level.balloons 同序）；poppedNow = 本步新爆索引，反馈层逐步消费后清零
  readonly balloons: BalloonState[]
  poppedCount = 0
  readonly poppedNow: number[] = []
  // balloonGate：全爆后 goals 才揭示并判定；翻转时刻供反馈层做揭示动画/音效
  readonly balloonGate: boolean
  revealed = true
  revealedAt = -1
  paused = false
  // 目标锚点 y（静态量构造期预存）：判定与渲染每 tick/帧消费，免重复采样；显式 y 覆盖地表推导
  readonly goalAnchorY: number[]

  private nextId = 1
  private usedHot = 0
  private usedCold = 0
  private spawnY: number
  private spawnVx: number
  private spawnVy: number

  // engine 可选：浏览器由 controller 注入（流体与渲染共享同一 wasm 实例/内存）；无头脚本/测试不传则自建独立实例
  constructor(level: LevelDef, engine?: EngineHandle, opts: { unlimited?: boolean } = {}) {
    this.level = level
    this.unlimited = opts.unlimited ?? false
    const { h, cell } = level.world
    // 地形场即流体网格（同公式同边距）：掩码直接交给内核，免二次建掩码。
    // 表达式一次烘焙（mbt 单次跨界替代 nx×ny 次 compileSdf 调用，见 sdf.ts bakeSdf）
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
    // 负 id 区段：与玩家源 id 空间隔离；born=-1 免生长动画（渲染 pop 恒为 1）
    this.fixedSources = level.fixed.map((f, i) => ({
      id: -i - 1,
      kind: f.kind,
      x: f.x,
      y: f.y,
      born: -1,
      wallBorn: 0,
      power: f.power,
    }))
    this.fans = level.fans
    this.balloonGate = level.balloonGate === true
    this.revealed = !this.balloonGate
    this.balloons = level.balloons.map((b) => ({ x: b.x, y: b.y, r: b.r, alive: true, poppedAt: 0, ox: 0, oy: 0, vx: 0, vy: 0 }))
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

  // 源计数增减：place 与 remove 共用的唯一落点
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
      paused: this.paused,
    }
  }

  // 出生状态复位：构造与 restart 共用（spawn 不变量落一处）；机头由 stepBody 自动追随风向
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
    this.resetBalloons()
    this.paused = false
    // 源在新的一局重放生长动画：born 归零（否则 time < born，渲染 pop 为负 → 源隐形）；wallBorn 重置为当前墙钟
    for (const s of this.sources) {
      s.born = 0
      s.wallBorn = performance.now()
    }
    this.resetPlane()
  }

  setPaused(paused: boolean) {
    this.paused = paused
  }

  // 从获胜态回到 playing（URL 恢复/重排用）：胜负判定与气球归零，源与时钟不动（重放不抹玩家布源）
  resumePlay() {
    this.phase = 'playing'
    this.visited.fill(false)
    this.visitedCount = 0
    this.resetBalloons()
    this.setPaused(false)
  }

  private resetBalloons() {
    for (const b of this.balloons) {
      b.alive = true
      b.poppedAt = 0
      b.ox = 0
      b.oy = 0
      b.vx = 0
      b.vy = 0
    }
    this.poppedCount = 0
    this.poppedNow.length = 0
    this.revealed = !this.balloonGate
    this.revealedAt = -1
  }

  canPlaceAt(x: number, y: number): boolean {
    const { w, h } = this.level.world
    // 顶部禁带 = min(TOP_BAND, h/6)：常规世界保留顶部净空（太阳/状态视觉区），小世界按比例收缩——
    // 与贴地净空（0.6）之和恒 < h，任何合法世界都不会"整图不可放置"
    if (x < 0.5 || x > w - 0.5 || y < Math.min(TOP_BAND, h / 6)) return false
    if (this.terrain.sample(x, y) < GROUND_PLACE_MARGIN) return false
    for (const s of this.sources) {
      if (Math.sqrt((s.x - x) * (s.x - x) + (s.y - y) * (s.y - y)) < MIN_SOURCE_GAP) return false
    }
    return true
  }

  hitSource(x: number, y: number): Source | null {
    let best: Source | null = null
    let bestDist = SOURCE_HIT_RADIUS
    for (const s of this.sources) {
      const d = Math.sqrt((s.x - x) * (s.x - x) + (s.y - y) * (s.y - y))
      if (d < bestDist) {
        bestDist = d
        best = s
      }
    }
    return best
  }

  // force 仅绕过"must be playing"（URL 状态恢复用，含获胜后重做）；预算与位置校验仍生效
  placeSource(x: number, y: number, kind: SourceKind, force = false): Source | null {
    if (!force && this.phase !== 'playing') return null
    if (!this.unlimited && (kind === 'hot' ? this.hotLeft <= 0 : this.coldLeft <= 0)) return null
    // 点在实体内时沿法向推出到净空——“在脚下放源”是核心交互，不应拒绝
    const p = projectOut(this.terrain, x, y, GROUND_SNAP_LIFT)
    // 落点钉到 URL 精度：模拟坐标 == 记录值，混沌流场下微小差异会发散，
    // 恢复状态的轨迹必须与现场轨迹位级一致
    const px = snapCoord(p.x)
    const py = snapCoord(p.y)
    if (!this.canPlaceAt(px, py)) return null
    const source: Source = { id: this.nextId++, kind, x: px, y: py, born: this.time, wallBorn: performance.now() }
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

  // URL 状态最小差异收敛：存活源保留原 id/born（不重播生长动画）；移除必须与目标列表比对（比对场上会永不删除）；幂等
  applySources(target: SourcePlacement[]): void {
    const match = (a: Source, b: SourcePlacement) =>
      a.kind === b.kind &&
      Math.abs(a.x - b.x) < URL_PRECISION_TOLERANCE &&
      Math.abs(a.y - b.y) < URL_PRECISION_TOLERANCE
    for (const s of [...this.sources]) {
      if (!target.some((t) => match(s, t))) this.removeSource(s.id)
    }
    for (const t of target) {
      if (!this.sources.some((s) => match(s, t))) this.placeSource(t.x, t.y, t.kind, true)
    }
  }

  step(dt: number) {
    if (this.paused || this.phase === 'won') return
    // time 先于 checkGoals 递增：won 冻结时展示的即为通关时刻
    this.time += dt
    this.applyAmbient(this.time)
    const rate = HEAT_RATE * dt
    for (const s of this.sources) {
      this.fluid.addHeat(s.x, s.y, s.kind === 'hot' ? rate : -rate)
    }
    for (const s of this.fixedSources) {
      this.fluid.addHeat(s.x, s.y, (s.kind === 'hot' ? rate : -rate) * (s.power ?? 1))
    }
    for (const f of this.fans) {
      const dir = fanDirection(f, this.time)
      this.fluid.addForce(f.x, f.y, Math.cos(dir), Math.sin(dir), f.power * dt, FAN_RADIUS)
    }
    this.fluid.step(dt)
    // SDF 全域有定义，地图外同样不入地（采样 clamp = 边缘延展）
    stepBody(this.plane, this.fluid, dt, this.terrain)
    if (this.terrain.sample(this.plane.x, this.plane.y) < GROUNDED_ALT) this.groundedTime += dt
    this.stepBalloons(dt)
    this.checkGoals()
  }

  // 气球一步：存活者风摆弹簧积分（采样点 = 当前圆心，反馈随摆自洽），随后撞爆判定。
  // 半隐式欧拉 @ 固定步长稳定（ω≈3.7 rad/s，K·dt²≪1）；每步只采存活气球，全爆后零开销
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
      // 撞爆：命中即爆，爆气沿气球心→飞机方向反推（bumper）；正中心命中退化向上弹（爆气流自然指向）
      const dx = p.x - bx
      const dy = p.y - by
      const d = Math.sqrt(dx * dx + dy * dy)
      if (d >= b.r + BALLOON_HIT_PAD) continue
      b.alive = false
      b.poppedAt = this.time
      this.poppedCount++
      this.poppedNow.push(i)
      const inv = d > 1e-4 ? 1 / d : 0
      p.vx += (d > 1e-4 ? dx * inv : 0) * BURST_KICK
      p.vy += (d > 1e-4 ? dy * inv : -1) * BURST_KICK
    }
    // gate 揭示翻转：全爆瞬间置位（time 先于判定递增，revealedAt 即本步时刻）
    if (
      !this.revealed &&
      this.poppedCount >= this.balloons.length
    ) {
      this.revealed = true
      this.revealedAt = this.time
    }
  }

  private static tmpAir = { x: 0, y: 0 }

  // 环境风强度/温度偏置：无潮汐关卡值与上 tick 恒定——跳过 setAmbient 的 2 次跨界与镜像写（幂等零数值影响）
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
    if (!this.revealed) return
    let changed = false
    for (let i = 0; i < this.level.goals.length; i++) {
      if (this.visited[i]) continue
      const g = this.level.goals[i]
      const gy = this.goalAnchorY[i] - GOAL_LIFT
      // 圆心/半径与渲染虚线圆一致：滑行与飞行同等计数（#11）；
      // 距离用 sqrt(a²+b²) 而非 Math.hypot（跨引擎位级一致）
      const dx = this.plane.x - g.x
      const dy = this.plane.y - gy
      const dist = Math.sqrt(dx * dx + dy * dy)
      // 非有限距离（防御：上游 bake 已拒发散）绝不判抵达
      if (!Number.isFinite(dist) || dist >= g.r) continue
      this.visited[i] = true
      this.visitedCount++
      changed = true
    }
    if (changed && this.visitedCount >= this.level.goals.length) this.phase = 'won'
  }
}

// 摇头风扇当前朝向：纯函数，模拟与渲染共用
export function fanDirection(f: FanDef, t: number): number {
  if (f.swing === undefined || f.period === undefined || f.swing <= 0) return f.dir
  return f.dir + f.swing * Math.sin((Math.PI * 2 * t) / f.period)
}
