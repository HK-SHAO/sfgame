import { expect, test } from 'vite-plus/test'
import { fanDirection } from '../app/game/simulation.ts'
import { makeSim } from './fixture.ts'

const spawn = { x: -5, y: 10, vx: 0 }

test('固定源：持续加热流体、玩家不可移除、不占预算', () => {
  const sim = makeSim({ spawn, fixed: [{ x: 30, y: 20, kind: 'hot' }] })
  for (let t = 0; t < 60; t++) sim.step(1 / 60)
  expect(sim.fluid.sampleTemp(30, 20)).toBeGreaterThan(1)
  expect(sim.sources).toHaveLength(0)
  expect(sim.fixedSources.length).toBe(1)
  expect(sim.hotLeft).toBe(4)
})

test('固定源功率：power=2 注入翻倍（同位置温度显著更高）', () => {
  const run = (power?: number) => {
    const sim = makeSim({ spawn, fixed: [{ x: 30, y: 20, kind: 'hot', power }] })
    for (let t = 0; t < 20; t++) sim.step(1 / 60)
    return sim.fluid.sampleTemp(30, 20)
  }
  expect(run()).toBeGreaterThan(1)
  expect(run(2)).toBeGreaterThan(run() * 1.5)
})

test('风扇：定向注入产生下风方向气流', () => {
  const sim = makeSim({ spawn, fans: [{ x: 20, y: 10, dir: 0, power: 3 }] })
  const out = { x: 0, y: 0 }
  for (let t = 0; t < 240; t++) sim.step(1 / 60)
  sim.fluid.sampleVelocity(24, 10, out)
  expect(out.x).toBeGreaterThan(1)
})

test('摇头风扇：朝向按周期正弦摆动（纯函数）', () => {
  const fan = { x: 0, y: 0, dir: 0, power: 1, swing: 0.5, period: 2 }
  expect(fanDirection(fan, 0)).toBeCloseTo(0, 10)
  expect(fanDirection(fan, 0.5)).toBeCloseTo(0.5, 10)
  expect(fanDirection(fan, 1.5)).toBeCloseTo(-0.5, 10)
  expect(fanDirection({ x: 0, y: 0, dir: 0.3, power: 1 }, 5)).toBe(0.3)
})
