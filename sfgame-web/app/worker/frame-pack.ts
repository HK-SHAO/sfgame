// 在 worker 内直接编成 GPU 纹理布局，主线程只上传
import { fadeRetention, TRAIL_FADE_T } from '../sim/trail.ts'
import { TRAIL_LEN } from '../sim/tracers.ts'
import { FIELD_TEMP_MAX, FIELD_VEL_SCALE, TRACER_COUNT, TRACER_TEX_W, TRACER_SCALE, TRACER_BIAS } from './protocol.ts'

const FADE_IN = 0.5
const FADE_OUT = 0.7
const TAIL_POINTS = 6
const FULL_SPEED = 4
// 与 moon/tracers.mbt 的 t_trail_sample 一致
const SAMPLE_DIST = 0.45

const u8 = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v)

export interface FieldViews {
  u: Float32Array
  v: Float32Array
  t: Float32Array
  fxU: Float32Array
  fxV: Float32Array
}

export function packField(out: Uint8Array, f: FieldViews, mask: Uint8Array, amb: { x: number; y: number; t: number }) {
  const n = mask.length
  for (let i = 0, o = 0; i < n; i++, o += 4) {
    const t = f.t[i] + amb.t
    const s = Math.sqrt(Math.min(1, Math.abs(t) / FIELD_TEMP_MAX)) * 127
    out[o] = u8(128 + (f.u[i] + amb.x * f.fxU[i]) * FIELD_VEL_SCALE)
    out[o + 1] = u8(128 + (f.v[i] + amb.x * f.fxV[i] + amb.y) * FIELD_VEL_SCALE)
    out[o + 2] = 128 + (t < 0 ? -s : s)
    out[o + 3] = mask[i] ? 0 : 255
  }
}

export interface TracerViews {
  time: number
  x: Float32Array
  y: Float32Array
  life: Float32Array
  maxLife: Float32Array
  trailX: Float32Array
  trailY: Float32Array
  trailT: Float32Array
  trailN: Uint8Array
}

function knot(out: Uint16Array, i: number, x: number, y: number, alpha: number) {
  const a = (x * TRACER_SCALE + TRACER_BIAS + 0.5) | 0
  const b = (y * TRACER_SCALE + TRACER_BIAS + 0.5) | 0
  out[i] = a
  out[i + 1] = b
  out[i + 2] = alpha * 65535 + 0.5
  out[i + 3] = (a >>> 16) | ((b >>> 16) << 8)
}

export function packTracers(out: Uint16Array, v: TracerViews) {
  const time = v.time
  const row = TRACER_TEX_W * 4
  for (let i = 0; i < TRACER_COUNT; i++) {
    const o = i * row
    const env = Math.max(0, Math.min(1, (v.maxLife[i] - v.life[i]) / FADE_IN, v.life[i] / FADE_OUT))
    const n = env > 0.02 ? Math.min(v.trailN[i], TRAIL_LEN) : 0
    out[o] = n > 0 ? n + 1 : 0
    if (n === 0) continue
    const base = i * TRAIL_LEN
    // 尾段平均速度决定亮度：静风几乎不可见，强风才成线
    const span = Math.max(0.05, time - v.trailT[base])
    const dx = v.x[i] - v.trailX[base]
    const dy = v.y[i] - v.trailY[base]
    const gust = 0.2 + 0.8 * Math.min(1, Math.sqrt(dx * dx + dy * dy) / span / FULL_SPEED)
    // 尾迹写满后每采一点整列前移一格：尾端淡出按采样进度滑动，移位那一刻亮度才不跳
    const last = base + n - 1
    const slide =
      n === TRAIL_LEN ? Math.min(1, Math.hypot(v.x[i] - v.trailX[last], v.y[i] - v.trailY[last]) / SAMPLE_DIST) : 0
    for (let k = 0; k < n; k++) {
      const p = o + (k + 1) * 4
      const alpha =
        env *
        gust *
        fadeRetention(time, v.trailT[base + k], TRAIL_FADE_T) *
        Math.min(1, Math.max(0, (k - slide) / TAIL_POINTS))
      knot(out, p, v.trailX[base + k], v.trailY[base + k], alpha)
    }
    const h = o + (n + 1) * 4
    knot(out, h, v.x[i], v.y[i], env * gust)
  }
}
