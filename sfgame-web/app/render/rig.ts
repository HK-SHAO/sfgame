// 相机取景（纯数学）：固定俯角的透视相机，求使玩法平面（z=0 世界矩形）完整入画的最近距离
import { MathUtils, PerspectiveCamera, Vector3 } from 'three'

export const FOV = 24
export const PITCH = MathUtils.degToRad(11)
const MARGIN = 0.985
// 画面下缘为选源坞多留的世界高度，坞不压住低处的站点
const DOCK = 5.5

export interface Framing {
  target: Vector3
  distance: number
}

const dir = new Vector3()
const p = new Vector3()

export function placeCamera(cam: PerspectiveCamera, target: Vector3, distance: number, pitch: number, yaw: number) {
  dir.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch))
  cam.position.copy(target).addScaledVector(dir, distance)
  cam.lookAt(target)
  cam.updateMatrixWorld()
}

export function frameWorld(cam: PerspectiveCamera, bounds: { w: number; h: number }): Framing {
  const world = { w: bounds.w, h: bounds.h + DOCK }
  const target = new Vector3(world.w / 2, -world.h / 2, 0)
  let distance = Math.max(world.w, world.h) * 3
  // 逐次：投影四角 → 按超出比例缩放距离 → 平移目标使四角居中；几何近似仿射，数次即收敛
  for (let k = 0; k < 14; k++) {
    placeCamera(cam, target, distance, PITCH, 0)
    let x0 = Infinity
    let x1 = -Infinity
    let y0 = Infinity
    let y1 = -Infinity
    for (const [x, y] of [
      [0, 0],
      [world.w, 0],
      [0, -world.h],
      [world.w, -world.h],
    ]) {
      p.set(x, y, 0).project(cam)
      x0 = Math.min(x0, p.x)
      x1 = Math.max(x1, p.x)
      y0 = Math.min(y0, p.y)
      y1 = Math.max(y1, p.y)
    }
    const halfH = distance * Math.tan(MathUtils.degToRad(FOV / 2))
    target.x += ((x0 + x1) / 2) * halfH * cam.aspect
    target.y += ((y0 + y1) / 2) * halfH
    distance *= Math.max((x1 - x0) / 2, (y1 - y0) / 2) / MARGIN
  }
  // 竖屏余量：六成留给天空、四成给地底
  const spare = distance * Math.tan(MathUtils.degToRad(FOV / 2)) * 2 - world.h
  if (cam.aspect < 1) target.y += spare * 0.1
  return { target, distance }
}
