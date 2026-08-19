import { describe, expect, it } from 'vitest'
import {
  PACK_MIN, PACK_SPAN, POINT_BYTES,
  TRACER_ROW_BYTES, TRACER_TEX_COLS, TRACER_TEX_ROWS,
  TRAIL_TEX_COLS, packPoint,
} from '../app/render/ribbons.ts'

// 着色器解码镜像：(hi*256+lo) × SPAN/65535 + MIN（独立复写 GLSL 解码式，守护打包与着色器语义同构）
const shaderDecode = (hi: number, lo: number) => (hi * 256 + lo) * (PACK_SPAN / 65535) + PACK_MIN

describe('ribbon 点纹理打包', () => {
  it('往返精度：典型世界坐标误差 < 0.005（亚像素）', () => {
    for (const [x, y] of [[0, 0], [12.34, 78.9], [127.5, 0.25], [-9.8, 85.1], [64.0019, 32]] as const) {
      const out = new Uint8Array(POINT_BYTES)
      packPoint(out, 0, x, y, 0.5)
      expect(Math.abs(shaderDecode(out[0], out[1]) - x)).toBeLessThan(0.005)
      expect(Math.abs(shaderDecode(out[2], out[3]) - y)).toBeLessThan(0.005)
    }
  })

  it('窗口外坐标钳制在 [MIN, MIN+SPAN) 内不解码出界', () => {
    const out = new Uint8Array(POINT_BYTES)
    packPoint(out, 0, -1000, 9999, 1)
    expect(shaderDecode(out[0], out[1])).toBe(PACK_MIN)
    expect(shaderDecode(out[2], out[3])).toBeCloseTo(PACK_MIN + PACK_SPAN, 2)
  })

  it('alpha 量化 8bit 且尾随字节恒 0', () => {
    const out = new Uint8Array(POINT_BYTES)
    packPoint(out, 0, 1, 1, 0.42)
    expect(out[4]).toBe(Math.round(0.42 * 255))
    expect([out[5], out[6], out[7]]).toEqual([0, 0, 0])
    packPoint(out, 0, 1, 1, 3)
    expect(out[4]).toBe(255)
    packPoint(out, 0, 1, 1, -1)
    expect(out[4]).toBe(0)
  })

  it('纹理布局口径：行字节与列数自洽', () => {
    expect(TRACER_ROW_BYTES).toBe(TRACER_TEX_COLS * 4)
    expect(TRACER_TEX_ROWS).toBe(400)
    expect(TRAIL_TEX_COLS % 2).toBe(0)
  })
})
