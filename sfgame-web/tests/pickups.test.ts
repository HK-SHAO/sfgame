import { expect, test } from 'vite-plus/test'
import { DT, makeSim, teleport } from './fixture.ts'

test('风环：进环即重定向速度，停留不重复触发，离开后可再触发', () => {
  const sim = makeSim({ rings: [{ x: 30, y: 20, dir: -Math.PI / 2, power: 20 }] })
  teleport(sim, 30, 20)
  expect(sim.ringNow).toEqual([0])
  expect(sim.plane.vy).toBeCloseTo(-20, 5)
  sim.step(DT)
  expect(sim.ringNow).toEqual([])
  teleport(sim, 50, 20)
  teleport(sim, 30, 20)
  expect(sim.ringNow).toEqual([0])
})

test('光羽：触碰即收，不影响过关；重开复位', () => {
  const sim = makeSim({
    feathers: [
      { x: 30, y: 20 },
      { x: 40, y: 20 },
    ],
  })
  teleport(sim, 31, 20)
  expect(sim.featherNow).toEqual([0])
  sim.step(DT)
  expect(sim.featherNow).toEqual([])
  expect(sim.hudState().feathers).toBe(1)
  teleport(sim, 60, 47)
  expect(sim.phase).toBe('won')
  sim.restart()
  expect(sim.featherCount).toBe(0)
})

test('飞丢：离场持续一段时间才判定，回场即撤销', () => {
  const sim = makeSim()
  teleport(sim, 200, 10)
  expect(sim.lost).toBe(false)
  for (let i = 0; i < 90; i++) sim.step(DT)
  expect(sim.lost).toBe(true)
  teleport(sim, 20, 10)
  expect(sim.lost).toBe(false)
})

test('过关余韵：风继续流动，时钟与飞机冻结', () => {
  const sim = makeSim()
  sim.placeSource(30, 40, 'hot')
  teleport(sim, 60, 47)
  const { time } = sim
  const x = sim.plane.x
  const before = sim.fluid.sampleTemp(30, 40)
  for (let i = 0; i < 30; i++) sim.stepAfterglow(DT)
  expect(sim.fluid.sampleTemp(30, 40)).toBeGreaterThan(before)
  expect([sim.time, sim.plane.x]).toEqual([time, x])
})
