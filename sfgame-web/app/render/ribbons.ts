// ribbon 点纹理打包（纯函数，可无头测试）：轨迹控制点编码为 RGBA8 纹理供顶点着色器取样，
// 每点 2 纹素 = xy 各 16bit 定点 + alpha 8bit。WebGL1 无可靠浮点纹理，定点避开兼容性。
import { TRAIL_LEN } from '../sim/particles.ts'
import { TRACER_COUNT } from '../sim/worker-protocol.ts'
import { PLANE_TRAIL_MAX_POINTS } from '../sim/trail.ts'

// 坐标定点口径：世界坐标映射到 [PACK_MIN, PACK_MIN+PACK_SPAN)，16bit 精度 ~0.004 世界单位（亚像素）；
// 地图 ≤128×80 + 流体边距 + 飞机出界余量恒在窗内，窗外钳制（极远处拖尾仅视觉层）
export const PACK_MIN = -64
export const PACK_SPAN = 256
const PACK_SCALE = 65535 / PACK_SPAN

// 每点 8 字节：纹素0 = x高/x低/y高/y低，纹素1 = alpha/0/0/0
export const POINT_BYTES = 8

export const TRACER_TEX_COLS = (TRAIL_LEN + 1) * 2 // 拖尾点 + 头点
export const TRACER_TEX_ROWS = TRACER_COUNT
export const TRACER_ROW_BYTES = TRACER_TEX_COLS * 4

// 可见窗上限 = 记录容量 + 追加的飞机位点
export const TRAIL_RIBBON_MAX_POINTS = PLANE_TRAIL_MAX_POINTS + 1
export const TRAIL_TEX_COLS = TRAIL_RIBBON_MAX_POINTS * 2
export const TRAIL_ROW_BYTES = TRAIL_TEX_COLS * 4

// 实例属性 stride（float）：row, np, alphaScale, headAlpha, r, g, b, unused
export const INSTANCE_FLOATS = 8

export function packPoint(out: Uint8Array, o: number, x: number, y: number, alpha: number) {
  let nx = Math.round((x - PACK_MIN) * PACK_SCALE)
  if (nx < 0) nx = 0
  else if (nx > 65535) nx = 65535
  let ny = Math.round((y - PACK_MIN) * PACK_SCALE)
  if (ny < 0) ny = 0
  else if (ny > 65535) ny = 65535
  let na = Math.round(alpha * 255)
  if (na < 0) na = 0
  else if (na > 255) na = 255
  out[o] = nx >> 8
  out[o + 1] = nx & 255
  out[o + 2] = ny >> 8
  out[o + 3] = ny & 255
  out[o + 4] = na
  out[o + 5] = 0
  out[o + 6] = 0
  out[o + 7] = 0
}

// 与顶点着色器解码同式（镜像守护见 tests/ribbons.test.ts）
export function unpackCoord(hi: number, lo: number): number {
  return (hi * 256 + lo) / PACK_SCALE + PACK_MIN
}
