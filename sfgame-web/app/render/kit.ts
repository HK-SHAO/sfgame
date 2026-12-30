// 玩法物件共用的几何、材质与站位。几何全局共享，换关只重建网格
import { Mesh, Object3D, Quaternion, Vector3, type BufferGeometry, type Material } from 'three'
import { paintMaterial } from './air.ts'
import type { Mark } from './marks.ts'
import * as shapes from './shapes.ts'

// 飞机独占 z=0 航道：可穿越的装置一律退到其后；下移量抵消俯角带来的视差，屏幕位置仍对准物理位置
export const BEHIND = -2.8
export const SINK = 0.54
export const BALLOON_COLORS = [0xff6b6b, 0xffb84d, 0x4ecdc4, 0x9b7bff, 0xff8ac2, 0x5aa9ff]

const lazy = <T>(make: () => T) => {
  let v: T | undefined
  return () => (v ??= make())
}

export const geo = {
  sun: lazy(shapes.sunBody),
  crown: lazy(shapes.sunCrown),
  ice: lazy(shapes.iceBody),
  iceCrown: lazy(shapes.iceCrown),
  fire: lazy(shapes.campfire),
  flame: lazy(shapes.flame),
  shrine: lazy(shapes.iceShrine),
  fan: lazy(shapes.fanHousing),
  blades: lazy(shapes.fanBlades),
  feather: lazy(shapes.featherGeometry),
  ring: lazy(shapes.ringGeometry),
  pole: lazy(shapes.poleGeometry),
  cloud: lazy(shapes.cloudGeometry),
  post: lazy(shapes.postGeometry),
  balloon: BALLOON_COLORS.map((c) => lazy(() => shapes.balloonBody(c))),
}

export const solid = lazy(() => paintMaterial())

export function shade(g: BufferGeometry, m: Material = solid()): Mesh {
  const mesh = new Mesh(g, m)
  mesh.castShadow = true
  return mesh
}

// 材质随关卡销毁的网格
export function own<T extends Mark | Mesh>(m: T): T {
  m.userData.owned = true
  return m
}

const Z = new Vector3(0, 0, 1)
const X = new Vector3(1, 0, 0)
const axis = new Vector3()
const qa = new Quaternion()
const qb = new Quaternion()

// 让局部 +z 指向风向，并朝镜头偏 out 分量：环与扇盘不会退化成一条线
export function aim(m: Object3D, dir: number, out: number) {
  axis.set(Math.cos(dir), -Math.sin(dir), out).normalize()
  m.quaternion.setFromUnitVectors(Z, axis)
}

// 先绕机身轴翻滚，再在画面内转到航向
export function pose(m: Object3D, angle: number, roll: number) {
  m.quaternion.copy(qa.setFromAxisAngle(Z, -angle)).multiply(qb.setFromAxisAngle(X, roll))
}
