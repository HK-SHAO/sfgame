import { expect, test } from 'vitest'
import { KNOWN_SOLUTIONS } from '../scripts/known-solutions.ts'
import { loadLevel } from '../scripts/solve-lib.ts'
import type { SourceTuple } from '../scripts/solve-lib.ts'
import { createEngine } from '../app/wasm/engine.ts'
import { LevelSimulation } from '../app/game/simulation.ts'

// 泄漏回归（P6）：同引擎顺序跑不同关卡，第二关结果必须与独立引擎一致。
// 根因曾为 q1/q2 平流 scratch 只在空气格写、回推采样读固体格的旧关残留——init 全量复位后钉死。
// 泄漏若存在会在第二关首帧即分叉，无需跑满通关：固定 4s 快照比较即可抓出（CI 慢 runner 上也宽裕）。
const DT = 1 / 60
const STEPS = 240

function runState(level: string, src: SourceTuple[], engine: ReturnType<typeof createEngine>) {
  const sim = new LevelSimulation(loadLevel(level), engine)
  for (const [x, y, k] of src) {
    expect(sim.placeSource(x, y, k)).not.toBeNull()
  }
  for (let t = 0; t < STEPS; t++) sim.step(DT)
  const p = sim.plane
  expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBe(true)
  return { x: p.x, y: p.y, vx: p.vx, vy: p.vy, phase: sim.phase, time: sim.time, ground: sim.groundedTime }
}

test('同一引擎跨关卡复用：第二关与独立实例逐位同结果', () => {
  const engine = createEngine()
  // 先跑一关污染引擎：旧关残留只可能经 init 复位后清除，第一关必须真实跑过
  runState('levels/level-1.json', KNOWN_SOLUTIONS['luo-yu'].src, engine)
  const reused = runState('levels/level-2.json', KNOWN_SOLUTIONS['fu-yao'].src, engine)
  const fresh = runState('levels/level-2.json', KNOWN_SOLUTIONS['fu-yao'].src, createEngine())
  expect(reused).toEqual(fresh)
}, 30000)
