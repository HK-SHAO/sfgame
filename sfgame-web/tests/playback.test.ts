import { describe, expect, it } from 'vite-plus/test'
import { Playback } from '../app/render/playback.ts'
import type { FrameSnapshot } from '../app/worker/protocol.ts'

const DT = 1 / 60
const shot = (time: number, x: number, vx: number): FrameSnapshot => ({
  time,
  extra: 0,
  phase: 'playing',
  plane: { x, y: 0, vx, vy: 0, angle: 0 },
  sources: [],
  visited: [],
  feathers: [],
  balloons: [],
  goalsRevealed: true,
  clouds: new Float32Array(),
  planeTrail: new Float32Array(),
  wind: { field: 0, rel: 0 },
})

describe('放映', () => {
  it('半速下每帧位移均匀，而非一动一停', () => {
    const p = new Playback()
    const seen: number[] = []
    for (let f = 0; f < 240; f++) {
      if (f % 2 === 0) p.push(shot((f / 2) * DT, (f / 2) * DT * 10, 10), 1)
      p.step(DT, 0.5)
      seen.push(p.plane.x)
    }
    const steps = seen.slice(121).map((x, i) => x - seen[120 + i])
    expect(Math.max(...steps) - Math.min(...steps)).toBeLessThan(0.02)
  })

  it('没有速度数据的量也连续：气球速度在快照交界处不折断', () => {
    const p = new Playback()
    const fine = DT / 10
    const y = (t: number) => Math.sin(t * 6) * 3
    const seen: number[] = []
    for (let f = 0; f < 2400; f++) {
      if (f % 40 === 0) {
        const t = f * fine
        p.push({ ...shot(t, 0, 0), balloons: [{ x: 10, y: y(t), r: 2, ax: 10, ay: 0, popped: false }] } as never, 4)
      }
      p.step(fine, 1)
      seen.push(p.balloon(0).y)
    }
    const v = seen.slice(1000).map((s, i) => (s - seen[999 + i]) / fine)
    const kink = Math.max(...v.slice(1).map((s, i) => Math.abs(s - v[i])))
    // 逐段直线插值会在交界处突变约 7；连续时只剩步长内的正常加速
    expect(kink).toBeLessThan(1.5)
  })

  it('重开时切断，不从旧位置滑过去', () => {
    const p = new Playback()
    p.push(shot(1, 50, 0), 1)
    p.step(DT, 1)
    expect(p.push(shot(0, 5, 0), 0)).toBe(true)
    p.step(DT, 1)
    expect(p.plane.x).toBe(5)
  })
})
