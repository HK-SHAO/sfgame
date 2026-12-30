import { FLORA, cloudGeometry } from '../app/render/shapes.ts'
import { PerspectiveCamera, Vector3 } from 'three'
import { expect, test } from 'vite-plus/test'
import { Camera } from '../app/render/camera.ts'
import { frameWorld, PITCH, placeCamera } from '../app/render/rig.ts'
import { scatter } from '../app/render/scatter.ts'
import { buildTerrainMesh } from '../app/render/terrain-mesh.ts'
import { bakeTerrain, FLUID_MARGIN } from '../app/sim/terrain.ts'

const world = { w: 76, h: 56 }
const terrain = bakeTerrain(
  (x, y) => Math.min(48 - y, Math.sqrt((x - 40) ** 2 + (y - 24) ** 2) - 7),
  world,
  0.75,
  FLUID_MARGIN,
)

test('地形网格：可见地表即碰撞面，索引与坐标有效', () => {
  const m = buildTerrainMesh(terrain, world)
  const count = m.position.length / 3
  expect(m.position.every(Number.isFinite)).toBe(true)
  expect(Math.max(...m.index.slice(0, 5000))).toBeLessThan(count)
  expect(m.index.length % 3).toBe(0)
  for (const c of m.contour) {
    if (c.x < 0 || c.x > world.w || c.y < 0 || c.y > world.h) continue
    expect(Math.abs(terrain.sample(c.x, c.y))).toBeLessThan(0.12)
    expect(c.nx * c.nx + c.ny * c.ny).toBeCloseTo(1, 3)
  }
})

test('地形网格：相邻面绕序一致，顶点法线不会互相抵消成黑斑', () => {
  const { index, position } = buildTerrainMesh(terrain, world)
  const count = position.length / 3
  const seen = new Set<number>()
  let twice = 0
  for (let i = 0; i < index.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      const edge = index[i + k] * count + index[i + ((k + 1) % 3)]
      if (seen.has(edge)) twice++
      seen.add(edge)
    }
  }
  expect(twice).toBe(0)
})

test('植被：确定性、让出玩法平面、草量守上限', () => {
  const m = buildTerrainMesh(terrain, world)
  const grow = () =>
    scatter(
      m,
      terrain,
      [
        ['round', 1],
        ['rock', 1],
      ],
      3,
      42,
      [],
      800,
    )
  const a = grow()
  expect(a).toEqual(grow())
  expect(a.grass.length / 5).toBeLessThanOrEqual(800)
  for (const list of a.plants.values()) for (const p of list) expect(p.z).toBeLessThan(-1.5)
})

test.each([16 / 9, 4 / 3, 390 / 844])('取景：宽高比 %f 下世界四角完整入画且贴边', (aspect) => {
  const cam = new PerspectiveCamera(24, aspect, 1, 2000)
  const f = frameWorld(cam, world)
  placeCamera(cam, f.target, f.distance, PITCH, 0)
  let reach = 0
  for (const [x, y] of [
    [0, 0],
    [76, 0],
    [0, -56],
    [76, -56],
  ]) {
    const p = new Vector3(x, y, 0).project(cam)
    expect(Math.abs(p.x)).toBeLessThan(1.02)
    expect(Math.abs(p.y)).toBeLessThan(1.02)
    reach = Math.max(reach, Math.abs(p.x), Math.abs(p.y))
  }
  expect(reach).toBeGreaterThan(0.93)
})

test('rotation uses the resized framing on the first frame without restarting the camera motion', () => {
  const rotated = new Camera(false)
  const reference = new Camera(false)
  const shot = { home: false, close: false, subject: new Vector3() }
  rotated.resize(568, 320, world)
  reference.resize(360, 760, world)
  for (const camera of [rotated, reference]) {
    camera.arrive(world, false)
    for (let i = 0; i < 36; i++) camera.step(1 / 60, shot)
  }
  rotated.resize(360, 760, world)
  for (let i = 0; i < 90; i++) {
    for (const camera of [rotated, reference]) camera.step(1 / 60, shot)
    const source = new Vector3(28, -18, 0)
    const difference = source.clone().project(rotated.cam).distanceTo(source.project(reference.cam))
    expect(difference).toBeLessThan(1e-8)
  }
})

test('云和植被的合并网格保留完整三角形与有效顶点属性', () => {
  const cloud = cloudGeometry()
  expect(cloud.index!.count).toBeGreaterThan(cloud.attributes.position.count)
  for (const g of [cloud, ...Object.values(FLORA).map((make) => make())]) {
    const count = g.attributes.position.count
    for (const a of Object.values(g.attributes)) {
      expect(a.count).toBe(count)
      expect(a.array.every(Number.isFinite)).toBe(true)
    }
    expect((g.index?.count ?? count) % 3).toBe(0)
    if (g.index) expect(g.index.array.every((i) => i >= 0 && i < count)).toBe(true)
    g.dispose()
  }
})
