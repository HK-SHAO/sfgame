import { expect, test } from 'vite-plus/test'
import { TRAIL_LEN } from '../app/sim/tracers.ts'
import { packTracers, type TracerViews } from '../app/worker/frame-pack.ts'
import { TRACER_BIAS, TRACER_COUNT, TRACER_SCALE, TRACER_TEX_W } from '../app/worker/protocol.ts'

test('尾迹打包保留有符号坐标和当前点，复用缓冲时不会带出失效粒子', () => {
  const n = TRACER_COUNT
  const k = n - 1
  let reads = 0
  const v: TracerViews = {
    get time() {
      reads++
      return 2
    },
    x: new Float32Array(n),
    y: new Float32Array(n),
    life: new Float32Array(n),
    maxLife: new Float32Array(n),
    trailN: new Uint8Array(n),
    trailX: new Float32Array(n * TRAIL_LEN),
    trailY: new Float32Array(n * TRAIL_LEN),
    trailT: new Float32Array(n * TRAIL_LEN),
  }
  v.life[k] = 1
  v.maxLife[k] = 3
  v.x[k] = 381.4
  v.y[k] = -8.765
  v.trailN[k] = TRAIL_LEN
  v.trailX[k * TRAIL_LEN] = -3.048
  v.trailY[k * TRAIL_LEN] = 272.1
  const row = TRACER_TEX_W * 4
  const out = new Uint16Array(row * n).fill(65535)
  packTracers(out, v)
  expect(reads).toBe(1)
  expect(out[0]).toBe(0)
  expect(out[row * k]).toBe(TRAIL_LEN + 1)
  const check = (i: number, x: number, y: number) => {
    const hi = out[i + 3]
    const px = out[i] + (hi % 256) * 65536
    const py = out[i + 1] + (hi >> 8) * 65536
    expect(Math.abs((px - TRACER_BIAS) / TRACER_SCALE - x)).toBeLessThanOrEqual(0.5 / TRACER_SCALE)
    expect(Math.abs((py - TRACER_BIAS) / TRACER_SCALE - y)).toBeLessThanOrEqual(0.5 / TRACER_SCALE)
  }
  check(row * k + 4, v.trailX[k * TRAIL_LEN], v.trailY[k * TRAIL_LEN])
  check(out.length - 4, v.x[k], v.y[k])
  expect(out.at(-2)).toBe(65535)
  v.life[k] = 0
  packTracers(out, v)
  expect(out[row * k]).toBe(0)
})
