// 关卡工坊：整批关卡共用一个线程池做搜索与验收。
//   pnpm levels map    <关卡.json…> [--kind h|c]   单源落点图：调难度时先看它，几秒一张
//   pnpm levels search <关卡.json…> [--flights 80] [--cap 42] [--out 目录]
//   pnpm levels check  [关卡.json…]   登记解 / 挂机 / 鲁棒性 / 光羽 / 标准时间
//   pnpm levels try    <关卡.json> <s 编码>  单个摆法，附航迹
import { setLocale } from '../app/core/locale.ts'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { isMainThread, parentPort, Worker } from 'node:worker_threads'
import { levelFromJson } from '../app/game/level-format.ts'
import { LevelSimulation } from '../app/game/simulation.ts'
import { snapCoord, sourceItem } from '../app/game/state.ts'
import type { LevelDef, LevelJson, SourcePlacement } from '../app/game/types.ts'
import { bakeTerrain, FLUID_MARGIN, surfaceY } from '../app/sim/terrain.ts'
import { bootEngine, createEngine, type EngineHandle } from '../app/wasm/engine.ts'
import { SOLUTIONS } from './solutions.ts'

setLocale('en')

const DT = 1 / 60
const ROBUST_MIN = 0.75

interface Job {
  id: number
  level: string
  src: SourcePlacement[]
  cap: number
  trace: boolean
}

export interface Flight {
  won: boolean
  time: number
  total: number
  grounded: number
  feathers: number
  // 搜索梯度：站点 ≫ 气球 > 距下一目标的最近距离
  score: number
  path?: [number, number][]
}

export function fly(
  level: LevelDef,
  src: SourcePlacement[],
  cap: number,
  trace: boolean,
  engine?: EngineHandle,
): Flight {
  const sim = new LevelSimulation(level, engine)
  const out: Flight = { won: false, time: -1, total: Infinity, grounded: 0, feathers: 0, score: -1e6 }
  for (const s of src) if (!sim.placeSource(s.x, s.y, s.kind)) return out
  const path: [number, number][] = []
  let near = Infinity
  let refX = Infinity
  let refY = Infinity
  let still = 0
  for (let i = 0; ; i++) {
    sim.step(DT)
    const { x, y } = sim.plane
    if (!Number.isFinite(x + y)) throw new Error('Non-finite flow')
    if (trace && i % Math.round(0.1 / DT) === 0) path.push([x, y])
    if (sim.phase === 'won') break
    if (sim.revealed) {
      near = Infinity
      level.goals.forEach((g, k) => {
        if (!sim.visited[k]) near = Math.min(near, Math.hypot(g.x - x, sim.goalAnchorY[k] - y))
      })
    }
    out.score = Math.max(out.score, sim.visitedCount * 1000 + sim.poppedCount * 150 - (near === Infinity ? 0 : near))
    if (Math.hypot(x - refX, y - refY) > 0.1) {
      refX = x
      refY = y
      still = i
    }
    if (sim.lost || (i - still) * DT > 5 || sim.time + sim.hudState().extra > cap) break
  }
  const hud = sim.hudState()
  out.won = sim.phase === 'won'
  out.time = sim.time
  out.total = out.won ? sim.time + hud.extra : Infinity
  out.grounded = sim.groundedTime
  out.feathers = sim.featherCount
  if (trace) out.path = path
  return out
}

function mulberry32(a: number) {
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

async function boot() {
  const r = await bootEngine(() => Promise.resolve(readFileSync(`${import.meta.dirname}/../app/wasm/sfengine.wasm`)))
  if (!r.ok) throw new Error(`Kernel load failed — ${r.error} (run node scripts/build-wasm.ts)`)
}

if (!isMainThread) {
  await boot()
  const engine = createEngine()
  const cache = new Map<string, LevelDef>()
  parentPort!.on('message', (j: Job) => {
    let level = cache.get(j.level)
    if (!level) cache.set(j.level, (level = levelFromJson(JSON.parse(j.level) as LevelJson)))
    parentPort!.postMessage({ id: j.id, r: fly(level, j.src, j.cap, j.trace, engine) })
  })
  parentPort!.postMessage({ id: 0 })
}

class Pool {
  private idle: Worker[] = []
  private all: Worker[] = []
  private queue: Job[] = []
  private pending = new Map<number, (r: Flight) => void>()
  private seq = 0

  constructor(size: number) {
    if (!Number.isSafeInteger(size) || size < 1) throw new Error('Expected a positive worker count')
    for (let i = 0; i < size; i++) {
      const w = new Worker(new URL(import.meta.url))
      w.on('message', (m: { id: number; r: Flight }) => {
        this.pending.get(m.id)?.(m.r)
        this.pending.delete(m.id)
        this.idle.push(w)
        this.pump()
      })
      w.on('error', (e) => {
        console.error(e)
        process.exit(1)
      })
      this.all.push(w)
    }
  }

  run(level: string, src: SourcePlacement[], cap: number, trace = false): Promise<Flight> {
    return new Promise((resolve) => {
      const id = ++this.seq
      this.pending.set(id, resolve)
      this.queue.push({ id, level, src, cap, trace })
      this.pump()
    })
  }

  private pump() {
    while (this.idle.length > 0 && this.queue.length > 0) this.idle.pop()!.postMessage(this.queue.shift())
  }

  close() {
    for (const w of this.all) void w.terminate()
  }
}

const encode = (src: SourcePlacement[]) => src.map((s) => sourceItem.encode(s)).join('_')
const decode = (raw: string) =>
  raw
    .split('_')
    .filter(Boolean)
    .map((p) => {
      const s = sourceItem.decode(p)
      if (!s) throw new Error(`Invalid layout — ${p}`)
      return s as SourcePlacement
    })

// 每个源的 8 邻域 ±1：玩家手点误差量级
const jitter = (src: SourcePlacement[]) =>
  src.flatMap((_, i) =>
    [
      [-1, -1],
      [0, -1],
      [1, -1],
      [-1, 0],
      [1, 0],
      [-1, 1],
      [0, 1],
      [1, 1],
    ].map(([dx, dy]) => src.map((s, j) => (j === i ? { ...s, x: snapCoord(s.x + dx), y: snapCoord(s.y + dy) } : s))),
  )

// 竞速搜索偏爱刀刃解：反复把每个源挪向"仍能过关的邻居"的重心，直到落进宽容区
async function settle(pool: Pool, text: string, start: SourcePlacement[], cap: number) {
  let best = { src: start, robust: 0 }
  let cur = start
  for (let round = 0; round < 4; round++) {
    const near = jitter(cur)
    const won = (await Promise.all(near.map((s) => pool.run(text, s, cap)))).map((r) => r.won)
    const robust = won.filter(Boolean).length / won.length
    if (round === 0 || robust > best.robust) best = { src: cur, robust }
    if (robust >= 0.88 || robust === 0) break
    const next = cur.map((s, i) => {
      const ok = near
        .slice(i * 8, i * 8 + 8)
        .filter((_, k) => won[i * 8 + k])
        .map((n) => n[i])
      if (ok.length === 0 || ok.length === 8) return s
      const push = (k: 'x' | 'y') =>
        snapCoord(s[k] + Math.max(-1.5, Math.min(1.5, (ok.reduce((a, n) => a + n[k] - s[k], 0) / ok.length) * 3)))
      return { ...s, x: push('x'), y: push('y') }
    })
    if (!(await pool.run(text, next, cap)).won) break
    cur = next
  }
  return best
}

interface Report {
  id: string
  idle: Flight
  tries: number
  rate: number
  best: { s: string; total: number; time: number; robust: number; path: [number, number][] }[]
}

async function search(pool: Pool, text: string, flights: number, cap: number): Promise<Report> {
  const level = levelFromJson(JSON.parse(text) as LevelJson)
  const terrain = bakeTerrain(level.sdf, level.world, level.world.cell, FLUID_MARGIN)
  const rng = mulberry32(7)
  const { w, h } = level.world
  const { hot, cold } = level.budget
  const idle = await pool.run(text, [], 90, true)
  const spot = (kind: SourcePlacement['kind']): SourcePlacement => {
    const x = 3 + rng() * (w - 6)
    const floor = Math.min(surfaceY(terrain, x, h), h) - 0.8
    return { x: Math.round(x), y: Math.round(Math.max(4, floor - rng() ** 1.4 * (floor - 4))), kind }
  }
  const random = (n: number) => {
    const bag = [...Array(hot).fill('hot'), ...Array(cold).fill('cold')].sort(() => rng() - 0.5)
    return bag.slice(0, n).map(spot)
  }
  const mutate = (src: SourcePlacement[], d: number) =>
    src.map((s) => ({
      ...s,
      x: Math.round(s.x + (rng() - 0.5) * d),
      y: Math.round(s.y + (rng() - 0.5) * d),
    }))
  const seen = new Map<string, { src: SourcePlacement[]; r: Flight }>()
  let limit = cap
  const flyOnce = async (src: SourcePlacement[]) => {
    const key = encode(src)
    if (seen.has(key)) return
    const r = await pool.run(text, src, limit)
    seen.set(key, { src, r })
    // 留 35% 余量：略慢但更鲁棒的解仍要入选
    limit = Math.min(limit, r.total * 1.35)
  }
  const max = hot + cold
  const opening = Math.min(36, flights)
  await Promise.all(Array.from({ length: opening }, (_, i) => flyOnce(random(1 + (i % Math.min(max, 3))))))
  const rate = [...seen.values()].filter((e) => e.r.won).length / seen.size
  const rank = () => [...seen.values()].sort((a, b) => a.r.total - b.r.total || b.r.score - a.r.score)
  let left = flights - opening
  await Promise.all(
    Array.from({ length: 6 }, async () => {
      while (left-- > 0) {
        const top = rank().slice(0, 8)
        await flyOnce(
          left % 5 === 0
            ? random(1 + Math.floor(rng() * max))
            : mutate(top[Math.floor(rng() ** 2 * top.length)].src, left % 2 ? 5 : 16),
        )
      }
    }),
  )
  const wins = rank().filter((e) => e.r.won)
  const distinct: typeof wins = []
  for (const e of wins) {
    if (distinct.length >= 6) break
    if (
      !distinct.some(
        (d) =>
          d.src.length === e.src.length &&
          d.src.every((s, i) => s.kind === e.src[i].kind && Math.hypot(s.x - e.src[i].x, s.y - e.src[i].y) < 4),
      )
    )
      distinct.push(e)
  }
  const best = await Promise.all(
    distinct.map(async (e) => {
      const { src, robust } = await settle(pool, text, e.src, cap * 1.5)
      const r = await pool.run(text, src, cap * 1.5, true)
      return { s: encode(src), total: r.total, time: r.time, robust, path: r.path! }
    }),
  )
  best.sort((a, b) => Number(b.robust >= ROBUST_MIN) - Number(a.robust >= ROBUST_MIN) || a.total - b.total)
  return { id: level.id, idle, tries: seen.size, rate, best }
}

async function check(pool: Pool, text: string): Promise<string[]> {
  const level = levelFromJson(JSON.parse(text) as LevelJson)
  const known = SOLUTIONS[level.id]
  if (!known) {
    const message = `${level.id} has no registered solution`
    console.error(message)
    return [message]
  }
  const errs: string[] = []
  const routes = [known.pace, known.feathers].map(decode)
  const [idle, pace, wings, ...robust] = await Promise.all([
    pool.run(text, [], 90),
    ...routes.map((s) => pool.run(text, s, 90)),
    ...jitter(routes[1]).map((s) => pool.run(text, s, 90)),
  ])
  const ratio = robust.filter((r) => r.won).length / robust.length
  if (idle.won) errs.push(`idle ${idle.time.toFixed(1)}s cleared`)
  if (!pace.won) errs.push('Pace route failed')
  else if (level.par !== undefined && pace.total > level.par)
    errs.push(`Pace route ${pace.total.toFixed(1)}s exceeds par ${level.par}s`)
  if (!wings.won) errs.push('Feather route failed')
  else if (wings.feathers < level.feathers.length)
    errs.push(`Feather route collected ${wings.feathers}/${level.feathers.length}`)
  if (ratio < ROBUST_MIN) errs.push(`robustness ${(ratio * 100).toFixed(0)}%`)
  console.log(
    `${errs.length ? '✗' : '✓'} ${level.id.padEnd(12)} pace ${pace.total.toFixed(1)} / par ${level.par ?? '—'} · feathers ${wings.feathers}/${level.feathers.length} ${wings.total.toFixed(1)}s · robustness ${(ratio * 100).toFixed(0)}%${errs.length ? ` · ${errs.join(', ')}` : ''}`,
  )
  return errs
}

async function main() {
  const [cmd, ...rest] = process.argv.slice(2)
  const files: string[] = []
  const flags = new Map<string, string>()
  for (let i = 0; i < rest.length; i++) {
    if (rest[i].startsWith('--')) flags.set(rest[i].slice(2), rest[++i])
    else files.push(rest[i])
  }
  await boot()
  const pool = new Pool(Number(flags.get('workers') ?? Math.max(1, availableParallelism() - 2)))
  const read = (f: string) => readFileSync(f, 'utf8')
  let failed = false
  if (cmd === 'map') {
    const kind = flags.get('kind') === 'c' ? 'cold' : 'hot'
    await Promise.all(
      files.map(async (f) => {
        const text = read(f)
        const { world } = JSON.parse(text) as LevelJson
        const cols = Array.from({ length: 12 }, (_, i) => Math.round((world.w * (i + 1)) / 13))
        const rows = Array.from({ length: 7 }, (_, i) => Math.round((world.h * (i + 1.5)) / 9))
        const idle = await pool.run(text, [], 90)
        const cells = await Promise.all(
          rows.map((y) => Promise.all(cols.map((x) => pool.run(text, [{ x, y, kind }], 40)))),
        )
        const mark = (r: Flight) => (r.won ? '●' : r.score >= 1000 ? '○' : r.time < 0 ? ' ' : '·')
        console.log(
          `\n${f.split('/').pop()}  idle${idle.won ? `✗ ${idle.time.toFixed(1)}s cleared` : '✓'}  ● cleared ○ checkpoint · missed\n${cells.map((row, i) => `${String(rows[i]).padStart(4)}  ${row.map(mark).join(' ')}`).join('\n')}`,
        )
      }),
    )
  } else if (cmd === 'search') {
    const cap = Number(flags.get('cap') ?? 42)
    const out = flags.get('out')
    let next = 0
    await Promise.all(
      [0, 1].map(async () => {
        while (next < files.length) {
          const f = files[next++]
          const r = await search(pool, read(f), Number(flags.get('flights') ?? 80), cap)
          console.log(
            `\n${r.id}  idle${r.idle.won ? `✗ ${r.idle.time.toFixed(1)}s cleared` : '✓'} · first batch hit rate ${(r.rate * 100).toFixed(0)}% · ${r.tries} tries`,
          )
          for (const b of r.best)
            console.log(
              `  ${b.total.toFixed(1)}s (flight ${b.time.toFixed(1)}) robustness ${(b.robust * 100).toFixed(0)}%  ${b.s}`,
            )
          if (r.best.length === 0)
            console.log(
              `  No solution · idle path ${r.idle
                .path!.filter((_, i) => i % 40 === 0)
                .map((p) => p.map(Math.round).join(','))
                .join(' ')}`,
            )
          if (out) writeFileSync(`${out}/${r.id}.json`, JSON.stringify(r))
        }
      }),
    )
  } else if (cmd === 'check') {
    const all = files.length
      ? files
      : readdirSync(`${import.meta.dirname}/../levels`)
          .filter((f) => f.endsWith('.json') && f !== 'level.schema.json')
          .map((f) => `${import.meta.dirname}/../levels/${f}`)
    failed = (await Promise.all(all.map((f) => check(pool, read(f))))).some((e) => e.length > 0)
  } else if (cmd === 'try') {
    const r = await pool.run(read(files[0]), decode(files[1] ?? ''), 90, true)
    console.log({
      ...r,
      path: r
        .path!.filter((_, i) => i % 5 === 0)
        .map(([x, y]) => `${x.toFixed(0)},${y.toFixed(0)}`)
        .join(' '),
    })
  } else {
    console.error('Usage: level-lab.ts map|search|check|try …')
    failed = true
  }
  pool.close()
  process.exit(failed ? 1 : 0)
}

if (isMainThread && import.meta.main) await main()
