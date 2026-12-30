import type { FluidLike } from '../sim/fluid.ts'
import type { Body } from '../sim/bodies.ts'
import type { Vec2 } from '../sim/types.ts'

const WIND_PROBE_FX = [0.22, 0.5, 0.78]
const WIND_PROBE_FY = [0.2, 0.35]
export const LAND_ALT = 0.05

export function buildWindProbes(w: number, h: number): Vec2[] {
  return WIND_PROBE_FX.flatMap((fx) => WIND_PROBE_FY.map((fy) => ({ x: fx * w, y: fy * h })))
}

// 每步调用：out 与 result 是共享临时量，不得新建对象
export function sampleWind(
  fluid: FluidLike,
  probes: Vec2[],
  plane: Body,
  out: Vec2,
  result: { field: number; rel: number },
): void {
  let sum = 0
  for (const pr of probes) {
    fluid.sampleVelocity(pr.x, pr.y, out)
    sum += Math.sqrt(out.x * out.x + out.y * out.y)
  }
  fluid.sampleVelocity(plane.x, plane.y, out)
  result.field = (sum + Math.sqrt(out.x * out.x + out.y * out.y)) / (probes.length + 1)
  result.rel = Math.sqrt((plane.vx - out.x) * (plane.vx - out.x) + (plane.vy - out.y) * (plane.vy - out.y))
}

export function isLanding(altBefore: number, altAfter: number, vyBefore: number): boolean {
  return altBefore > LAND_ALT && altAfter <= LAND_ALT && vyBefore > 0
}
