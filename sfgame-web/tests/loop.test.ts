import { afterEach, beforeEach, expect, test, vi } from 'vite-plus/test'
import { GameLoop, MAX_STEPS } from '../app/core/loop.ts'

let rafCb: FrameRequestCallback | null = null
let nowMs = 0

beforeEach(() => {
  rafCb = null
  nowMs = 0
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    rafCb = cb
    return 1
  })
  vi.stubGlobal('cancelAnimationFrame', () => {
    rafCb = null
  })
  vi.stubGlobal('performance', { now: () => nowMs })
})

afterEach(() => vi.unstubAllGlobals())

function frame(dtMs: number) {
  nowMs += dtMs
  const cb = rafCb!
  rafCb = null
  cb(nowMs)
}

function run(rate: number, frames: number, dtMs: number) {
  const steps: number[] = []
  let renders = 0
  const loop = new GameLoop({ advance: (n) => steps.push(n), render: () => renders++ })
  loop.setRate(rate)
  loop.start()
  for (let i = 0; i < frames; i++) frame(dtMs)
  return { loop, steps, renders, total: steps.reduce((a, b) => a + b, 0) }
}

test('步数正比于时间 × 倍速，60Hz 下每帧恰一步不抖动', () => {
  const one = run(1, 120, 1000 / 60)
  expect(one.steps).toEqual(Array(120).fill(1))
  expect(run(4, 60, 1000 / 60).total).toBe(240)
  expect(run(0.5, 120, 1000 / 60).total).toBe(60)
})

test('高刷屏：模拟仍 60 步/秒，渲染封顶约 120Hz', () => {
  const r = run(1, 240, 1000 / 240)
  expect(r.total).toBeGreaterThanOrEqual(59)
  expect(r.total).toBeLessThanOrEqual(61)
  expect(r.renders).toBeLessThanOrEqual(122)
})

test('欠账封顶：长卡顿丢时间而非累积，回落后立即恢复节奏', () => {
  const r = run(16, 10, 200)
  expect(Math.max(...r.steps)).toBe(MAX_STEPS)
  r.loop.setRate(1)
  r.steps.length = 0
  frame(1000 / 60)
  expect(r.steps[0] ?? 0).toBeLessThanOrEqual(2)
})

test('回调抛错：记录并停机，不再续帧', () => {
  const err = vi.spyOn(console, 'error').mockImplementation(() => {})
  const loop = new GameLoop({
    advance: () => {
      throw new Error('boom')
    },
    render: () => {},
  })
  loop.start()
  frame(20)
  expect(err).toHaveBeenCalled()
  expect(rafCb).toBeNull()
  err.mockRestore()
})

test('render failure reaches the recovery screen once and stops rendering', () => {
  const onError = vi.fn()
  const loop = new GameLoop({
    advance: () => {},
    render: () => {
      throw new Error('context lost')
    },
    onError,
  })
  loop.start()
  frame(20)
  expect(onError).toHaveBeenCalledTimes(1)
  expect(rafCb).toBeNull()
})
