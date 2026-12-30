import { expect, test } from 'vite-plus/test'
import { validateLevelJson } from '../app/game/level-validate.ts'
import { DT, FLAT, makeSim } from './fixture.ts'

const BALLOON = { x: 30, y: 20, r: 2 }

test('风摆：常风驱动偏移趋近 风×GAIN 且钳在半径比例内，无风则静息锚点', () => {
  const windy = makeSim({ balloons: [BALLOON], ambient: { x: 4, y: 0 } })
  for (let t = 0; t < 120; t++) windy.step(DT)
  const b = windy.balloons[0]
  expect(b.ox).toBeGreaterThan(0.1)
  expect(b.ox).toBeLessThanOrEqual(b.r * 0.25 + 1e-4)
  expect(Math.abs(b.oy)).toBeLessThan(0.05)
  const calm = makeSim({ balloons: [BALLOON] })
  for (let t = 0; t < 120; t++) calm.step(DT)
  expect(Math.abs(calm.balloons[0].ox)).toBeLessThan(1e-4)
}, 15000)

test('撞爆：飞机入球即爆，反推沿中心→飞机方向（自上方坠入被弹向上），事件随步清零', () => {
  const sim = makeSim({ balloons: [BALLOON] })
  sim.plane.x = BALLOON.x
  sim.plane.y = BALLOON.y - 0.3
  const vyBefore = sim.plane.vy
  sim.step(DT)
  const b = sim.balloons[0]
  expect(b.alive).toBe(false)
  expect(sim.poppedCount).toBe(1)
  expect(sim.poppedNow).toEqual([0])
  expect(sim.plane.vy).toBeLessThan(vyBefore)
  sim.step(DT)
  expect(sim.poppedNow).toHaveLength(0)
})

test('balloonGate：未全爆不判定 goals，全爆揭示后判定恢复', () => {
  const sim = makeSim({
    balloons: [BALLOON],
    balloonGate: true,
    goals: [{ x: 10, y: 10, r: 5 }],
  })
  expect(sim.revealed).toBe(false)
  for (let t = 0; t < 30; t++) sim.step(DT)
  expect(sim.visitedCount).toBe(0)
  expect(sim.phase).toBe('playing')
  sim.plane.x = BALLOON.x
  sim.plane.y = BALLOON.y
  sim.step(DT)
  expect(sim.revealed).toBe(true)
  sim.plane.x = 10
  sim.plane.y = 10
  sim.plane.vx = 0
  sim.plane.vy = 0
  sim.step(DT)
  expect(sim.visitedCount).toBe(1)
  expect(sim.phase).toBe('won')
})

test('无 gate 关卡 revealed 恒 true：气球纯障碍不影响过关判定', () => {
  const sim = makeSim({ balloons: [BALLOON] })
  expect(sim.revealed).toBe(true)
})

test('restart / resumePlay：气球、揭示态与胜负判定归零，源与时钟语义各随其旧', () => {
  const sim = makeSim({ balloons: [BALLOON], balloonGate: true })
  sim.plane.x = BALLOON.x
  sim.plane.y = BALLOON.y
  sim.step(DT)
  expect(sim.revealed).toBe(true)
  sim.restart()
  expect(sim.balloons[0].alive).toBe(true)
  expect(sim.poppedCount).toBe(0)
  expect(sim.revealed).toBe(false)
  expect(sim.time).toBe(0)
  sim.plane.x = BALLOON.x
  sim.plane.y = BALLOON.y
  sim.step(DT)
  sim.phase = 'won'
  sim.resumePlay()
  expect(sim.balloons[0].alive).toBe(true)
  expect(sim.revealed).toBe(false)
  expect(sim.phase).toBe('playing')
})

test('校验：balloonGate 需非空 balloons；字段边界与顶层白名单生效', () => {
  const gateNoBalloon = validateLevelJson({ ...FLAT, balloonGate: true })
  expect(gateNoBalloon.some((e) => e.includes('balloonGate'))).toBe(true)
  const gateFalse = validateLevelJson({ ...FLAT, balloons: [BALLOON], balloonGate: false })
  expect(gateFalse.some((e) => e.includes('balloonGate'))).toBe(true)
  const ok = validateLevelJson({ ...FLAT, balloons: [BALLOON], balloonGate: true })
  expect(ok).toEqual([])
  const badR = validateLevelJson({ ...FLAT, balloons: [{ ...BALLOON, r: 99 }] })
  expect(badR.some((e) => e.includes('balloons[0].r'))).toBe(true)
})
