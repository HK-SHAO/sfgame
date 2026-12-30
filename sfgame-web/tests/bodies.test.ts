import { expect, test } from 'vite-plus/test'
import { createBody, stepBody } from '../app/sim/bodies.ts'
import { createFluid } from '../app/sim/fluid.ts'
import type { TerrainLike } from '../app/sim/terrain.ts'

const flat = (y0: number): TerrainLike => ({
  sample: (_x, y) => y0 - y,
  normal: (_x, _y, out) => {
    out.x = 0
    out.y = -1
  },
})

function makeCalmFluid() {
  return createFluid({
    nx: 8,
    ny: 8,
    cell: 10,
    buoyancy: 0,
    tMax: 9,
    sourceRadius: 1,
    velDamping: 1,
    tDamping: 1,
    iterations: 2,
    margin: 0,
  })
}

const DT = 1 / 60

test('飞出地图：不受边界拦截，延展地面仍接住它', () => {
  const fluid = makeCalmFluid()
  const body = createBody(74, 39)
  body.vx = 20
  const ground = flat(40)
  for (let i = 0; i < 120; i++) stepBody(body, fluid, DT, ground)
  expect(body.x).toBeGreaterThan(76)
  expect(body.y).toBe(40)
})

test('垂直风：超过悬停阈值抬升、不足则下落', () => {
  const ground = flat(100)
  const up = makeCalmFluid()
  up.setAmbient(0, -2)
  const rising = createBody(30, 50)
  for (let i = 0; i < 120; i++) stepBody(rising, up, DT, ground)
  expect(rising.y).toBeLessThan(50)

  const weak = makeCalmFluid()
  weak.setAmbient(0, -0.5)
  const sinking = createBody(30, 50)
  for (let i = 0; i < 120; i++) stepBody(sinking, weak, DT, ground)
  expect(sinking.y).toBeGreaterThan(50)
})

test('静风落地：质点静息在地面上且最终停住', () => {
  const fluid = makeCalmFluid()
  const ground = flat(40)
  const body = createBody(30, 36)
  body.vx = 4
  for (let i = 0; i < 600; i++) stepBody(body, fluid, DT, ground)
  expect(body.y).toBe(40)
  expect(body.vx).toBe(0)
})

test('水平风推动贴地质点', () => {
  const fluid = makeCalmFluid()
  fluid.setAmbient(2, 0)
  const ground = flat(40)
  const body = createBody(30, 40)
  for (let i = 0; i < 240; i++) stepBody(body, fluid, DT, ground)
  expect(body.x).toBeGreaterThan(33)
  expect(body.y).toBe(40)
})

test('机头朝向：顺风向右飞则朝右、向左飞则朝左', () => {
  const ground = flat(100)
  const right = makeCalmFluid()
  right.setAmbient(6, 0)
  const r = createBody(20, 30)
  for (let i = 0; i < 120; i++) stepBody(r, right, DT, ground)
  expect(Math.cos(r.angle)).toBeGreaterThan(0.9)

  const left = makeCalmFluid()
  left.setAmbient(-6, 0)
  const l = createBody(40, 30)
  for (let i = 0; i < 120; i++) stepBody(l, left, DT, ground)
  expect(Math.cos(l.angle)).toBeLessThan(-0.9)
})

// 平面斜率 t 的坡（地表过 (0, g0)，y 向下）：sdf = (g0 − t·x − y)/√(1+t²)，法向朝天侧
test('垂直墙：高速冲击不穿越、法向速度被移除', () => {
  const fluid = makeCalmFluid()
  const wall: TerrainLike = {
    sample: (x, _y) => 30 - x,
    normal: (_x, _y, out) => {
      out.x = -1
      out.y = 0
    },
  }
  const body = createBody(20, 20)
  body.vx = 40
  for (let i = 0; i < 60; i++) {
    stepBody(body, fluid, DT, wall)
    expect(wall.sample(body.x, body.y)).toBeGreaterThanOrEqual(0)
  }
  expect(body.x).toBeLessThanOrEqual(30)
})

test('45° 陡坡：切向重力胜过摩擦（μ=0.3），无风自然下滑', () => {
  const fluid = makeCalmFluid()
  const g0 = 40
  const t = Math.tan(Math.PI / 4)
  const norm = Math.hypot(1, t)
  const slope: TerrainLike = {
    sample: (x, y) => (g0 - t * x - y) / norm,
    normal: (_x, _y, out) => {
      out.x = -t / norm
      out.y = -1 / norm
    },
  }
  const body = createBody(20, g0 - t * 20)
  for (let i = 0; i < 900; i++) {
    stepBody(body, fluid, DT, slope)
    expect(slope.sample(body.x, body.y)).toBeGreaterThanOrEqual(-1e-6)
  }
  expect(body.x).toBeLessThan(18)
})

test('缓坡（<摩擦角 16.7°）：摩擦停驻，不蠕动', () => {
  const fluid = makeCalmFluid()
  const g0 = 44
  const t = Math.tan(Math.PI / 18)
  const norm = Math.hypot(1, t)
  const slope: TerrainLike = {
    sample: (x, y) => (g0 - t * x - y) / norm,
    normal: (_x, _y, out) => {
      out.x = -t / norm
      out.y = -1 / norm
    },
  }
  const body = createBody(10, g0 - t * 10)
  body.vx = -0.5 / norm
  body.vy = 0.5 * (t / norm)
  for (let i = 0; i < 300; i++) stepBody(body, fluid, DT, slope)
  expect(Math.hypot(body.vx, body.vy)).toBe(0)
})
