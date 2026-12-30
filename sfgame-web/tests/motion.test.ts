import { describe, expect, it } from 'vite-plus/test'
import { Glide, hermite, quintic, Slip, smoother, splinePath, Spring } from '../app/core/motion.ts'

describe('连续运动', () => {
  it('Glide：目标跳变时位置、速度、加速度都不跳变，且无过冲', () => {
    const g = new Glide(0)
    const dt = 1e-3
    const xs: number[] = []
    for (let i = 0; i < 4000; i++) xs.push(g.step(i < 300 ? 1 : 3, dt, 8))
    const diff = (a: number[]) => a.slice(1).map((v, i) => (v - a[i]) / dt)
    const acc = diff(diff(xs))
    const jump = Math.max(...diff(acc).map((v) => Math.abs(v) * dt))
    expect(jump).toBeLessThan(3)
    expect(Math.max(...xs)).toBeLessThanOrEqual(3 + 1e-9)
    expect(xs.at(-1)).toBeCloseTo(3, 4)
  })

  it('Glide：结果与步长划分无关', () => {
    const a = new Glide(0)
    const b = new Glide(0)
    a.step(5, 0.3, 6)
    for (let i = 0; i < 30; i++) b.step(5, 0.01, 6)
    expect(a.value).toBeCloseTo(b.value, 9)
    expect(a.velocity).toBeCloseTo(b.velocity, 9)
  })

  it('quintic：复现端点并精确重建五次多项式', () => {
    const f = (t: number) => t ** 5 - 2 * t ** 3 + t
    const v = (t: number) => 5 * t ** 4 - 6 * t ** 2 + 1
    const a = (t: number) => 20 * t ** 3 - 12 * t
    const h = 0.4
    expect(quintic(f(1), v(1), a(1), f(1 + h), v(1 + h), a(1 + h), h, 0.3)).toBeCloseTo(f(1 + 0.3 * h), 10)
  })

  it('Spring：结果与步长划分无关，中途改目标速度连续', () => {
    const a = new Spring()
    const b = new Spring()
    a.step(1, 0.2, 14, 0.5)
    for (let i = 0; i < 20; i++) b.step(1, 0.01, 14, 0.5)
    expect(a.value).toBeCloseTo(b.value, 9)
    const before = a.velocity
    a.step(-3, 1e-6, 14, 0.5)
    expect(a.velocity).toBeCloseTo(before, 2)
  })

  it('Slip：平时分毫不差，突变时从原处滑过去', () => {
    const s = new Slip()
    for (let i = 0; i < 10; i++) expect(s.step(i * 0.1, 1 / 60, 1, 8)).toBe(i * 0.1)
    const seen = [0.9]
    for (let i = 0; i < 120; i++) seen.push(s.step(20, 1 / 60, 1, 8))
    expect(seen[1]).toBeLessThan(1.5)
    expect(Math.max(...seen)).toBeLessThanOrEqual(20 + 1e-9)
    expect(seen.at(-1)).toBeCloseTo(20, 3)
  })

  it('hermite：端点位置与速度吻合', () => {
    const e = 1e-6
    const at = (t: number) => hermite(2, 3, 5, -1, t)
    expect([at(0), at(1)]).toEqual([2, 5])
    expect((at(e) - at(0)) / e).toBeCloseTo(3, 4)
    expect((at(1) - at(1 - e)) / e).toBeCloseTo(-1, 4)
  })

  it('smoother 与样条的边界', () => {
    expect([smoother(-1), smoother(0.5), smoother(2)]).toEqual([0, 0.5, 1])
    expect(splinePath([0, 3, 6], [0, 3, 6])).toBe('M0 0C1 1 2 2 3 3C4 4 5 5 6 6')
  })
})
