// 最佳航线的影子：10Hz 采样，Int16 定点压缩
import { fromBase64Url, toBase64Url } from '../core/base64.ts'

const GHOST_DT = 0.1
const SCALE = 100
const MAX_POINTS = 1200

export type GhostPath = Int16Array

export class GhostRecorder {
  private data: number[] = []

  clear() {
    this.data = []
  }

  push(time: number, p: { x: number; y: number }) {
    const want = Math.floor(time / GHOST_DT + 1e-6) + 1
    // 高倍速下一帧跨多个采样点：补齐以保持下标 = 时间
    while (this.data.length / 2 < Math.min(want, MAX_POINTS)) this.data.push(quantize(p.x), quantize(p.y))
  }

  path(): GhostPath {
    return new Int16Array(this.data)
  }
}

const quantize = (v: number) => Math.max(-32768, Math.min(32767, Math.round(v * SCALE)))

export function sampleGhost(g: GhostPath, time: number): { x: number; y: number; angle: number } | null {
  const n = g.length / 2
  const s = time / GHOST_DT
  const i = Math.floor(s)
  if (i < 0 || i >= n - 1) return null
  const f = s - i
  const x0 = g[i * 2] / SCALE
  const y0 = g[i * 2 + 1] / SCALE
  const x1 = g[i * 2 + 2] / SCALE
  const y1 = g[i * 2 + 3] / SCALE
  return { x: x0 + (x1 - x0) * f, y: y0 + (y1 - y0) * f, angle: Math.atan2(y1 - y0, x1 - x0) }
}

export function encodeGhost(g: GhostPath): string {
  return toBase64Url(new Uint8Array(g.buffer, g.byteOffset, g.byteLength))
}

export function decodeGhost(text: string): GhostPath | null {
  try {
    const b = fromBase64Url(text)
    if (b.length === 0 || b.length % 4 !== 0 || b.length > MAX_POINTS * 4) return null
    return new Int16Array(b.slice().buffer)
  } catch {
    return null
  }
}
