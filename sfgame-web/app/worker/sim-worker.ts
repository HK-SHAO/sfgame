import engineUrl from '../wasm/sfengine.wasm?url'
import { bootEngine, mainEngine, type EngineHandle } from '../wasm/engine.ts'
import { LevelSimulation } from '../game/simulation.ts'
import { levelFromJson } from '../game/level-format.ts'
import { levelSeed } from '../core/seed.ts'
import { totalPenaltySeconds } from '../game/timer.ts'
import { SIM_DT } from '../core/loop.ts'
import { buildWindProbes, isLanding, sampleWind } from '../sim/wind.ts'
import { Tracers, TRAIL_LEN } from '../sim/tracers.ts'
import { Clouds } from '../sim/clouds.ts'
import { PLANE_TRAIL_FADE, PLANE_TRAIL_MAX_POINTS, PLANE_TRAIL_SAMPLE, Trail } from '../sim/trail.ts'
import { FLUID_MARGIN } from '../sim/terrain.ts'
import { packField, packTracers } from './frame-pack.ts'
import {
  TRACER_COUNT,
  TRACER_TEX_W,
  type FrameSnapshot,
  type SimCue,
  type SimEvent,
  type SimRequest,
  type SourceView,
} from './protocol.ts'

const LAND_MIN_GAP = 0.15
// 高倍速一批多步时按墙钟穿插出帧，画面不因批量推进而掉帧
const FRAME_GAP_MS = 14
const TRACER_WORDS = TRACER_COUNT * TRACER_TEX_W * 4

type Body<T> = T extends unknown ? Omit<T, 'epoch'> : never

let engine: EngineHandle
let sim: LevelSimulation
let tracers: Tracers
let clouds: Clouds
let planeTrail: Trail
let windProbes: { x: number; y: number }[]
let epoch = -1
let lastHud = ''
let lastLand = -Infinity
let lostSent = false
let cues: SimCue[] = []
let fieldPool: ArrayBuffer[] = []
const tracerPool: ArrayBuffer[] = []
const TRACER_BYTES = TRACER_WORDS * Uint16Array.BYTES_PER_ELEMENT
const tmpAir = { x: 0, y: 0 }
const wind = { field: 0, rel: 0 }

function post(msg: Body<SimEvent>, transfer: Transferable[] = []) {
  ;(self as unknown as { postMessage(m: SimEvent, t: Transferable[]): void }).postMessage(
    { ...msg, epoch } as SimEvent,
    transfer,
  )
}

const enginePromise = bootEngine(async () => {
  const res = await fetch(engineUrl)
  if (!res.ok) throw new Error(`wasm ${res.status}`)
  return res.arrayBuffer()
})

self.addEventListener('message', (e: MessageEvent<SimRequest>) => {
  void enginePromise
    .then((boot) => {
      if (!boot.ok) throw new Error(`WASM load failed: ${boot.error}`)
      engine ??= mainEngine()
      handle(e.data)
    })
    .catch((err: unknown) => {
      self.postMessage({
        t: 'fatal',
        epoch: e.data.epoch,
        message: err instanceof Error ? err.message : String(err),
      } satisfies SimEvent)
    })
})

function handle(m: SimRequest) {
  if (m.t === 'load') {
    epoch = m.epoch
    load(m)
    return
  }
  if (m.epoch !== epoch) return
  switch (m.t) {
    case 'step':
      recycle(m.recycle)
      step(m.n)
      return
    case 'place': {
      const s = sim.placeSource(m.x, m.y, m.kind)
      if (!s) {
        post({ t: 'deny', kind: m.kind, clientX: m.clientX, clientY: m.clientY })
        return
      }
      post({ t: 'placed', kind: m.kind, x: s.x, y: s.y })
      postSources()
      break
    }
    case 'remove':
      if (sim.phase === 'won' || !sim.removeSource(m.id)) return
      post({ t: 'removed' })
      postSources()
      break
    case 'sources':
      if (sim.phase === 'won') sim.resumePlay()
      sim.applySources(m.list)
      postSources()
      break
    case 'restart':
      sim.restart()
      planeTrail.clear()
      lastLand = -Infinity
      lostSent = false
      break
    case 'togglePause':
      if (sim.phase !== 'playing') return
      sim.setPaused(!sim.paused)
      break
  }
  maybeHud()
  postFrame(0, 0)
}

function load(m: Extract<SimRequest, { t: 'load' }>) {
  const level = levelFromJson(m.json, true)
  const world = level.world
  sim = new LevelSimulation(level, engine, { unlimited: m.unlimited })
  sim.applySources(m.sources)
  tracers = new Tracers(
    engine,
    TRACER_COUNT,
    world,
    sim.terrain,
    TRAIL_LEN,
    FLUID_MARGIN,
    levelSeed(level.id, 0x85ebca6b),
  )
  clouds = new Clouds(levelSeed(level.id), world, sim.terrain)
  planeTrail = new Trail(PLANE_TRAIL_MAX_POINTS, PLANE_TRAIL_SAMPLE, PLANE_TRAIL_FADE)
  windProbes = buildWindProbes(world.w, world.h)
  lastHud = ''
  lastLand = -Infinity
  lostSent = false
  cues = []
  // 自定义网格与尾迹可能等长，此时共用同一个回收池。
  fieldPool = sim.terrain.nx * sim.terrain.ny * 4 === TRACER_BYTES ? tracerPool : []
  const t = sim.terrain
  const field = t.field.slice()
  post(
    {
      t: 'ready',
      level: {
        terrain: { nx: t.nx, ny: t.ny, cell: t.cell, origin: t.originX, field },
        world,
        goals: level.goals.map((g, i) => ({ x: g.x, r: g.r, anchorY: sim.goalAnchorY[i] })),
        fixedSources: sim.fixedSources.map(sourceView),
        fans: level.fans,
        rings: level.rings,
        feathers: level.feathers,
      },
    },
    [field.buffer],
  )
  maybeHud()
  postFrame(0, 0)
}

const sourceView = (s: SourceView): SourceView => ({ id: s.id, kind: s.kind, x: s.x, y: s.y })

function step(n: number) {
  let t0 = performance.now()
  let done = 0
  for (let i = 0; i < n; i++) {
    stepOnce()
    done++
    const el = performance.now() - t0
    if (i < n - 1 && el < FRAME_GAP_MS) continue
    maybeHud()
    postFrame(done, el / done)
    done = 0
    t0 = performance.now()
  }
}

function stepOnce() {
  if (sim.paused) return
  if (sim.phase === 'won') {
    sim.stepAfterglow(SIM_DT)
    tracers.step(SIM_DT, sim.sources)
    clouds.step(SIM_DT, sim.fluid)
    return
  }
  const p = sim.plane
  const altBefore = sim.terrain.sample(p.x, p.y)
  const vyBefore = p.vy
  const revealedBefore = sim.revealed

  sim.step(SIM_DT)
  tracers.step(SIM_DT, sim.sources)
  clouds.step(SIM_DT, sim.fluid)
  planeTrail.push(p.x, p.y, sim.time)
  sampleWind(sim.fluid, windProbes, p, tmpAir, wind)

  if (isLanding(altBefore, sim.terrain.sample(p.x, p.y), vyBefore) && sim.time - lastLand > LAND_MIN_GAP) {
    lastLand = sim.time
    cues.push({ k: 'land', speed: vyBefore })
  }
  for (const i of sim.poppedNow) cues.push({ k: 'pop', i })
  for (const i of sim.ringNow) cues.push({ k: 'ring', i })
  for (const i of sim.featherNow) cues.push({ k: 'feather', i, n: sim.featherCount })
  if (sim.revealed && !revealedBefore) cues.push({ k: 'reveal' })
  for (const i of sim.goalsNow) cues.push({ k: 'goal', i, won: (sim.phase as string) === 'won' })
  if (sim.lost && !lostSent) {
    lostSent = true
    cues.push({ k: 'lost' })
  }
}

// 只在字段变化时发：时间与罚时随帧走
function maybeHud() {
  const s = sim.hudState()
  const key = `${s.phase}|${s.hotLeft}|${s.coldLeft}|${s.sources}|${s.feathers}|${s.paused}`
  if (key === lastHud) return
  lastHud = key
  post({ t: 'hud', state: s })
}

function postSources() {
  post({ t: 'sources', list: sim.sources.map((s) => ({ x: s.x, y: s.y, kind: s.kind })) })
}

function recycle(bufs: ArrayBuffer[]) {
  const fieldBytes = sim.terrain.nx * sim.terrain.ny * 4
  for (const b of bufs) {
    if (b.byteLength === TRACER_BYTES) tracerPool.push(b)
    else if (b.byteLength === fieldBytes) fieldPool.push(b)
  }
}

function postFrame(steps: number, tickMs: number) {
  const { nx, ny, mask } = sim.terrain
  const field = new Uint8Array(fieldPool.pop() ?? new ArrayBuffer(nx * ny * 4))
  packField(field, sim.fluid.fieldViews(), mask, engine.ambient)
  const packed = new Uint16Array(tracerPool.pop() ?? new ArrayBuffer(TRACER_BYTES))
  packTracers(packed, tracers)
  const out = cues
  cues = []
  post({ t: 'frame', steps, tickMs, snapshot: snapshot(), cues: out, field, tracers: packed }, [
    field.buffer,
    packed.buffer,
  ])
}

function snapshot(): FrameSnapshot {
  const p = sim.plane
  const cloud = new Float32Array(clouds.count * 4)
  for (let i = 0; i < clouds.count; i++) {
    const k = i * 4
    cloud[k] = clouds.x[i]
    cloud[k + 1] = clouds.y[i]
    cloud[k + 2] = clouds.radius[i]
    cloud[k + 3] = clouds.alpha[i]
  }
  const trail = new Float32Array(planeTrail.count * 3)
  planeTrail.forEachPoint((x, y, t, k) => {
    trail[k * 3] = x
    trail[k * 3 + 1] = y
    trail[k * 3 + 2] = t
  })
  return {
    time: sim.time,
    extra: totalPenaltySeconds(sim.sources.length, sim.groundedTime),
    phase: sim.phase,
    plane: { x: p.x, y: p.y, vx: p.vx, vy: p.vy, angle: p.angle },
    sources: sim.sources.map(sourceView),
    visited: sim.visited.slice(),
    feathers: sim.feathers.slice(),
    balloons: sim.balloons.map((b) => ({ x: b.x + b.ox, y: b.y + b.oy, ax: b.x, ay: b.y, r: b.r, alive: b.alive })),
    goalsRevealed: sim.revealed,
    clouds: cloud,
    planeTrail: trail,
    wind: { ...wind },
  }
}
