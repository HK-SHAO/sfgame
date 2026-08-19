import { readFileSync } from 'node:fs'
import { GROUND_PENALTY_RATE, SOURCE_PENALTY } from '../app/game/timer.ts'
import { sourceItem } from '../app/game/state.ts'
import { levelFromJson, parseLevelText } from '../app/game/level-format.ts'
import { LevelSimulation } from '../app/game/simulation.ts'
import type { LevelDef } from '../app/game/types.ts'
import { bakeTerrain, surfaceY, FLUID_MARGIN, type Terrain } from '../app/sim/terrain.ts'
import { bootEngine, type EngineHandle } from '../app/wasm/engine.ts'

// FINE_DT 与浏览器固定步长 SIM_DT 一致（无头 ↔ 真机同语义）；粗筛是"另一套物理"，胜点必须 FINE_DT 精验
export const FINE_DT = 1 / 60

// 无头引导：wasm 缺失/不可用直接抛错——脚本场景下无声回退等于产出假结果
export async function initBackend(): Promise<void> {
  const ok = await bootEngine(() =>
    Promise.resolve(readFileSync(`${import.meta.dir}/../app/wasm/sfengine.wasm`)),
  )
  if (!ok) throw new Error('WASM 引擎（sfengine.wasm）加载失败，请先 bun run build:wasm')
}

export type SourceTuple = [number, number, 'hot' | 'cold']

export interface CandidateMetric {
  won: boolean
  time: number
  groundTime: number
  progress: number
  // 源个数：耗时优先级按"总耗时 = time + 罚时×源数"排序，评估时带上以便跨源数比较
  sources: number
}

export function loadLevel(file: string): LevelDef {
  return levelFromJson(parseLevelText(readFileSync(file, 'utf8')), true)
}

export interface EvalOptions {
  dt?: number
  cap?: number
  // 早停：卡死检测（仅搜索用，verify 不传）——10s 内位移 < 0.05 判死局提前终止，
  // 太激进会截断"等风"型候选（中途停滞等气流再动的解），10s 平衡吞吐与召回
  earlyExit?: boolean
}

// 适应度梯度：已访问站点 >> 撞爆气球（gate 关卡未揭示前 visitedCount 恒 0，需中间梯度，权重仅够排序不喧宾夺主）>> 横向推进
function progressOf(sim: LevelSimulation, level: LevelDef): number {
  return sim.visitedCount * 1000 + sim.poppedCount * 40 + Math.min(sim.plane.x, level.world.w)
}

export function evalCandidate(
  level: LevelDef,
  src: SourceTuple[],
  opts: EvalOptions = {},
  // 复用引擎实例（顺序评估场景：worker 全程一个、主进程 verify 循环一个）——免每次重建 wasm 实例与钉死内存
  engine?: EngineHandle,
): CandidateMetric {
  const dt = opts.dt ?? FINE_DT
  const cap = opts.cap ?? 120
  const earlyExit = opts.earlyExit ?? false
  const sim = new LevelSimulation(level, engine)
  // 坐标统一舍入到 1 位小数：URL 只保留 1 位小数，候选解必须"URL 可放置"才有效（刀刃解玩家无法复现）
  for (const [x, y, k] of src) {
    const placed = sim.placeSource(Math.round(x * 10) / 10, Math.round(y * 10) / 10, k)
    if (!placed) {
      return { won: false, time: -1, groundTime: 0, progress: 0, sources: src.length }
    }
  }
  let stall = 0
  let refX = sim.plane.x
  let refY = sim.plane.y
  for (let t = 0; t < cap; t += dt) {
    sim.step(dt)
    const p = sim.plane
    // 流场发散（NaN/Inf）即内核在此运行时不可信：抛错而非继续产出假"通关"
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) {
      throw new Error('流场发散（NaN）：当前运行时无法正确执行 WASM 流体内核')
    }
    if (sim.phase === 'won') {
      // 贴地秒数直取 sim.groundedTime：与游戏罚时同口径，免手工重复累计
      // 通关时刻取 step 后的 sim.time（游戏端先 time+=dt 再判胜，展示口径同源）
      return { won: true, time: sim.time, groundTime: sim.groundedTime, progress: level.goals.length, sources: src.length }
    }
    if (earlyExit) {
      const dx = p.x - refX
      const dy = p.y - refY
      if (dx * dx + dy * dy < 0.0025) {
        stall = stall + 1
      } else {
        stall = 0
        refX = p.x
        refY = p.y
      }
      if (stall > 600) {
        return { won: false, time: -1, groundTime: sim.groundedTime, progress: progressOf(sim, level), sources: src.length }
      }
    }
  }
  return {
    won: false,
    time: -1,
    groundTime: sim.groundedTime,
    progress: progressOf(sim, level),
    sources: src.length,
  }
}

// 解质量只看总耗时（与游戏罚时同源，见 app/game/timer.ts）：总耗时 = 通关时间 + 源罚 4s/个 + 贴地罚 1s/s。
// 贴地罚时是"软成本"：爬行解物理上就慢，贴地秒数再逐秒加罚，无需硬性飞行门槛
export function totalTime(m: CandidateMetric): number {
  return m.time + SOURCE_PENALTY * m.sources + GROUND_PENALTY_RATE * m.groundTime
}

export function better(a: CandidateMetric, b: CandidateMetric): boolean {
  if (a.won !== b.won) return a.won
  if (a.won) {
    const ta = totalTime(a)
    const tb = totalTime(b)
    if (ta !== tb) return ta < tb
    return a.time < b.time
  }
  return a.progress > b.progress
}

export interface RobustnessResult {
  ok: number
  total: number
  failed: string[]
}

// 扰动鲁棒性：每个源 8 邻域 ±1 位移后重跑，通关占比 ≥75%（6/8）才算宽容好上手（G7）；失败按 x,y,k 罗列
export function verifyRobustness(level: LevelDef, sources: SourceTuple[], cap = 120, engine?: EngineHandle): RobustnessResult {
  const moves = [
    [-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1],
  ]
  let ok = 0
  const failed: string[] = []
  for (let i = 0; i < sources.length; i++) {
    const [x, y, k] = sources[i]
    for (const [dx, dy] of moves) {
      const perturbed = sources.map((s, j) => (j === i ? [x + dx, y + dy, k] as SourceTuple : s))
      const r = evalCandidate(level, perturbed, { dt: FINE_DT, cap }, engine)
      if (r.won) ok++
      else failed.push(sourceItem.encode({ x: x + dx, y: y + dy, kind: k }))
    }
  }
  return { ok, total: sources.length * moves.length, failed }
}

// 烘焙地形场缓存（与模拟同规格）：候选点网格只读地表高度，免每关重复烘焙
const terrainCache = new WeakMap<LevelDef, Terrain>()
function levelTerrain(level: LevelDef): Terrain {
  let t = terrainCache.get(level)
  if (!t) {
    const { w, h, cell } = level.world
    t = bakeTerrain(level.sdf, { w, h }, cell, FLUID_MARGIN)
    terrainCache.set(level, t)
  }
  return t
}

// minDy：候选点离地高度下限。贴地源（dy=0.7）扰动 y+1 即埋进地形失效，结构鲁棒上限 5/8，
// 高鲁棒解需中高位源，用此参数把 GA 搜索域抬离地面
export function spotGrid(level: LevelDef, minDy = 0): SourceTuple[] {
  const t = levelTerrain(level)
  const spots: SourceTuple[] = []
  for (let x = 4; x <= level.world.w - 4; x += 2) {
    const gy = surfaceY(t, x, level.world.h)
    for (const dy of [0.7, 8, 16]) {
      if (dy < minDy) continue
      const y = Math.max(3, gy - dy)
      spots.push([x, y, 'hot'], [x, y, 'cold'])
    }
  }
  return spots
}

export function mulberry32(seed: number) {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const FALLBACK_METRIC: CandidateMetric = { won: false, time: -1, groundTime: 0, progress: 0, sources: 0 }

// 并行评估子进程池：stdin/stdout 逐行 JSON；worker 意外退出时在途任务按失败计并补起替身（否则 Promise 永不 resolve 无声挂死）。
// cap 随任务下发：--solve 用 35s 快筛，--refine 用长 cap（既有解耗时可能超 35s）。
// worker 用当前运行时（process.execPath，bun 下即 bun）执行 TS 源码，无需预编译
export class WorkerPool {
  private procs: Array<{ proc: import('bun').Subprocess; buf: string; idle: boolean; jobId: number }> = []
  private queue: Array<{ src: SourceTuple[]; cap?: number; resolve: (m: CandidateMetric) => void }> = []
  private closed = false
  private levelFile: string

  constructor(levelFile: string, count: number) {
    this.levelFile = levelFile
    for (let i = 0; i < count; i++) this.spawn()
  }

  private spawn() {
    const proc = Bun.spawn([process.execPath, `${import.meta.dir}/solve-worker.ts`, this.levelFile], {
      cwd: import.meta.dir,
      stdin: 'pipe',
      stdout: 'pipe',
      stderr: 'pipe',
    })
    const w = { proc, buf: '', idle: true, jobId: 0 }
    this.procs.push(w)
    void proc.exited.then(() => {
      if (this.closed) return
      const i = this.procs.indexOf(w)
      if (i >= 0) this.procs.splice(i, 1)
      if (w.jobId > 0 && this.pending.has(w.jobId)) {
        this.pending.get(w.jobId)!(FALLBACK_METRIC)
        this.pending.delete(w.jobId)
      }
      this.spawn()
      this.pump()
    }).catch(() => { })

    const decoder = new TextDecoder()
    // stderr 字节直写透传：不经解码（逐块零替换符风险、跨块 UTF-8 无损——每块新建解码器会拆坏多字节序列）；
    // 流异常（worker 被 kill）吞掉，避免未处理拒绝噪音
    void (async () => {
      if (proc.stderr) {
        for await (const chunk of proc.stderr) process.stderr.write(chunk)
      }
    })().catch(() => { })

    void (async () => {
      for await (const chunk of proc.stdout) {
        w.buf += decoder.decode(chunk)
        let nl: number
        while ((nl = w.buf.indexOf('\n')) >= 0) {
          const line = w.buf.slice(0, nl).trim()
          w.buf = w.buf.slice(nl + 1)
          if (!line) continue
          try {
            const msg = JSON.parse(line) as { id: number; m: CandidateMetric }
            if (this.pending.has(msg.id)) {
              this.pending.get(msg.id)!(msg.m)
              this.pending.delete(msg.id)
            }
          } catch {
          }
          w.idle = true
          this.pump()
        }
      }
    })().catch(() => { })

    this.pump()
  }

  private pending = new Map<number, (m: CandidateMetric) => void>()
  private nextId = 0

  private pump() {
    for (const w of this.procs) {
      if (!w.idle || this.queue.length === 0) continue
      const job = this.queue.shift()!
      const id = ++this.nextId
      w.idle = false
      w.jobId = id
      this.pending.set(id, job.resolve)
      if (w.proc.stdin && typeof w.proc.stdin !== 'number') {
        w.proc.stdin.write(`${JSON.stringify({ id, src: job.src, cap: job.cap })}\n`)
        w.proc.stdin.flush()
      }
    }
  }

  evaluate(list: SourceTuple[][], cap?: number): Promise<CandidateMetric[]> {
    if (list.length === 0) return Promise.resolve([])
    const out = new Array<CandidateMetric>(list.length)
    return new Promise((resolveAll) => {
      let done = 0
      for (let i = 0; i < list.length; i++) {
        this.queue.push({
          src: list[i],
          cap,
          resolve: (m) => {
            out[i] = m
            if (++done === list.length) resolveAll(out)
          },
        })
      }
      this.pump()
    })
  }

  async close() {
    this.closed = true
    for (const w of this.procs) w.proc.kill()
    this.procs = []
  }
}
