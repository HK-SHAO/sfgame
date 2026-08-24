import { expect, test } from 'vitest'
import { levelFromJson } from '../app/game/level-format.ts'
import { LevelSimulation } from '../app/game/simulation.ts'
import { validateLevelJson } from '../app/game/level-validate.ts'
import type { LevelJson } from '../app/game/types.ts'

// 空关卡骨架：测试各自补 balloons/balloonGate
const BASE: LevelJson = {
  id: 'test-balloon',
  name: 't',
  tagline: 't',
  win: { title: 't', text: 't' },
  world: { w: 76, h: 56, cell: 0.75 },
  terrain: { sdf: '50 - y' },
  budget: { hot: 2, cold: 2 },
  spawn: { x: 10, y: 10 },
  goals: [{ x: 60, r: 5 }],
}
const BALLOON = { x: 30, y: 20, r: 2 }

const make = (j: Partial<LevelJson>) => new LevelSimulation(levelFromJson({ ...BASE, ...j }))

// 风摆收敛：欠阻尼弹簧阻尼比 ζ≈0.29，2s（120 步）收敛至稳态 ~90%，断言阈值已容差；
// 缩短步数让 CI 慢 runner 上不逼近默认 5s 超时；显式 timeout 防御 vitest 并发争抢
test(
  '风摆：常风驱动偏移趋近 风×GAIN 且钳在半径比例内，无风则静息锚点',
  () => {
    const windy = make({ balloons: [BALLOON], ambient: { x: 4, y: 0 } })
    for (let t = 0; t < 120; t++) windy.step(1 / 60)
    const b = windy.balloons[0]
    expect(b.ox).toBeGreaterThan(0.1)
    expect(b.ox).toBeLessThanOrEqual(b.r * 0.25 + 1e-4)
    expect(Math.abs(b.oy)).toBeLessThan(0.05)
    const calm = make({ balloons: [BALLOON] })
    for (let t = 0; t < 120; t++) calm.step(1 / 60)
    expect(Math.abs(calm.balloons[0].ox)).toBeLessThan(1e-4)
  },
  15000,
)

test('撞爆：飞机入球即爆，反推沿中心→飞机方向（自上方坠入被弹向上），事件随步清零', () => {
  const sim = make({ balloons: [BALLOON] })
  sim.plane.x = BALLOON.x
  // 略高于球心：本步重力下坠后仍在心上方，爆气指向向上（y 向下坐标）
  sim.plane.y = BALLOON.y - 0.3
  const vyBefore = sim.plane.vy
  sim.step(1 / 60)
  const b = sim.balloons[0]
  expect(b.alive).toBe(false)
  expect(b.poppedAt).toBeGreaterThan(0)
  expect(sim.poppedCount).toBe(1)
  expect(sim.poppedNow).toEqual([0])
  expect(sim.plane.vy).toBeLessThan(vyBefore)
  sim.step(1 / 60)
  expect(sim.poppedNow).toHaveLength(0)
})

test('balloonGate：未全爆不判定 goals，全爆揭示后判定恢复，revealedAt 即揭示时刻', () => {
  const sim = make({
    balloons: [BALLOON],
    balloonGate: true,
    goals: [{ x: 10, y: 10, r: 5 }],
  })
  expect(sim.revealed).toBe(false)
  // 飞机出生即在抵达圆内：未揭示不得计数
  for (let t = 0; t < 30; t++) sim.step(1 / 60)
  expect(sim.visitedCount).toBe(0)
  expect(sim.phase).toBe('playing')
  // 撞爆唯一气球 → 揭示，revealedAt 为本步时刻
  sim.plane.x = BALLOON.x
  sim.plane.y = BALLOON.y
  sim.step(1 / 60)
  expect(sim.revealed).toBe(true)
  expect(sim.revealedAt).toBeGreaterThan(0)
  // 回到圆内 → 判定恢复并过关
  sim.plane.x = 10
  sim.plane.y = 10
  sim.plane.vx = 0
  sim.plane.vy = 0
  sim.step(1 / 60)
  expect(sim.visitedCount).toBe(1)
  expect(sim.phase).toBe('won')
})

test('无 gate 关卡 revealed 恒 true：气球纯障碍不影响过关判定', () => {
  const sim = make({ balloons: [BALLOON] })
  expect(sim.revealed).toBe(true)
})

test('restart / resumePlay：气球、揭示态与胜负判定归零，源与时钟语义各随其旧', () => {
  const sim = make({ balloons: [BALLOON], balloonGate: true })
  sim.plane.x = BALLOON.x
  sim.plane.y = BALLOON.y
  sim.step(1 / 60)
  expect(sim.revealed).toBe(true)
  sim.restart()
  expect(sim.balloons[0].alive).toBe(true)
  expect(sim.poppedCount).toBe(0)
  expect(sim.revealed).toBe(false)
  expect(sim.time).toBe(0)
  // resumePlay 同样归零（获胜态重放路径）
  sim.plane.x = BALLOON.x
  sim.plane.y = BALLOON.y
  sim.step(1 / 60)
  sim.phase = 'won'
  sim.resumePlay()
  expect(sim.balloons[0].alive).toBe(true)
  expect(sim.revealed).toBe(false)
  expect(sim.phase).toBe('playing')
})

test('校验：balloonGate 需非空 balloons；字段边界与顶层白名单生效', () => {
  const gateNoBalloon = validateLevelJson({ ...BASE, balloonGate: true })
  expect(gateNoBalloon.some((e) => e.includes('balloonGate'))).toBe(true)
  const gateFalse = validateLevelJson({ ...BASE, balloons: [BALLOON], balloonGate: false })
  expect(gateFalse.some((e) => e.includes('balloonGate'))).toBe(true)
  const ok = validateLevelJson({ ...BASE, balloons: [BALLOON], balloonGate: true })
  expect(ok).toEqual([])
  const badR = validateLevelJson({ ...BASE, balloons: [{ ...BALLOON, r: 99 }] })
  expect(badR.some((e) => e.includes('balloons[0].r'))).toBe(true)
})
