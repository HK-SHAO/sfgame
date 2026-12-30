import { expect, test } from 'vite-plus/test'
import { surfaceY } from '../app/sim/terrain.ts'
import { DT, makeSim, teleport } from './fixture.ts'

test('站点乱序抵达同样计数，全部抵达即过关', () => {
  const sim = makeSim({
    goals: [
      { x: 20, r: 5 },
      { x: 40, r: 5 },
      { x: 60, r: 5 },
    ],
  })
  teleport(sim, 60, 46)
  expect(sim.visited).toEqual([false, false, true])
  teleport(sim, 20, 46)
  expect(sim.phase).toBe('playing')
  teleport(sim, 40, 46)
  expect(sim.phase).toBe('won')
})

test('贴地滑入与飞入同等计数', () => {
  for (const y of [49.5, 45]) {
    const sim = makeSim()
    teleport(sim, 60, y)
    expect(sim.phase).toBe('won')
  }
})

test('显式 y 锚点覆盖地表推导（洞内站点）', () => {
  const sim = makeSim({ terrain: { sdf: 'smax(flat(32), -circle(30, 46, 6), 2)' }, goals: [{ x: 30, y: 48, r: 3 }] })
  expect(sim.goalAnchorY[0]).toBe(48)
  expect(surfaceY(sim.terrain, 30, 56)).toBeLessThan(48)
  teleport(sim, 30, 46)
  expect(sim.phase).toBe('won')
})

test('潮汐：四分之一周期为峰、四分之三周期反向', () => {
  const sim = makeSim({ ambient: { x: 0.5, y: 0, tide: { period: 4, ampX: 3 } } })
  const air = { x: 0, y: 0 }
  const at = (t: number) => {
    while (sim.time < t - DT / 2) sim.step(DT)
    sim.fluid.sampleVelocity(30, 15, air)
    return air.x
  }
  expect(at(1)).toBeGreaterThan(2)
  expect(at(3)).toBeLessThan(-1.5)
})

test('计时与罚时：按场上源计费，移除减免，过关冻结', () => {
  const sim = makeSim()
  const a = sim.placeSource(20, 30, 'hot')!
  sim.placeSource(40, 30, 'cold')
  for (let i = 0; i < 60; i++) sim.step(DT)
  expect(sim.hudState()).toMatchObject({ extra: 8, sources: 2 })
  expect(sim.hudState().time).toBeCloseTo(1, 5)
  sim.removeSource(a.id)
  expect(sim.hudState().extra).toBe(4)
  teleport(sim, 60, 46)
  const frozen = sim.hudState().time
  for (let i = 0; i < 30; i++) sim.step(DT)
  expect(sim.hudState().time).toBe(frozen)
})
