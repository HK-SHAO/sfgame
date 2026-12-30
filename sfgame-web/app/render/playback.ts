// 放映（纯计算）：模拟以固定步长出快照，画面按自己的时钟在快照之间取样——
// 帧率、倍速与线程抖动都不再体现为跳动。显示落后模拟约一批步数
import { quintic } from '../core/motion.ts'
import type { FrameSnapshot } from '../sim/worker-protocol.ts'

const DT = 1 / 60
const KEEP = 6

export interface Pose {
  x: number
  y: number
  angle: number
}

const wrap = (a: number) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2))
const lerp = (a: number, b: number, t: number) => a + (b - a) * t

export class Playback {
  private frames: { at: number; s: FrameSnapshot }[] = []
  private clock = 0
  private batch = 1
  readonly plane: Pose = { x: 0, y: 0, angle: 0 }
  // 当前显示时刻对应的模拟时间
  time = 0

  // 返回 true = 时间倒流（重开），画面应切断
  push(s: FrameSnapshot, steps: number): boolean {
    const last = this.frames.at(-1)
    const cut = last !== undefined && s.time < last.s.time
    if (cut) this.frames = []
    const from = this.frames.at(-1)
    if (!from) {
      this.frames.push({ at: 0, s })
      this.clock = 0
    } else if (steps === 0) from.s = s
    else {
      this.batch = steps
      this.frames.push({ at: from.at + steps * DT, s })
      if (this.frames.length > KEEP) this.frames.shift()
    }
    return cut
  }

  clear() {
    this.frames = []
  }

  get latest(): FrameSnapshot | null {
    return this.frames.at(-1)?.s ?? null
  }

  step(dt: number, rate: number) {
    const end = this.frames.at(-1)
    if (!end) return
    const goal = end.at - this.batch * DT
    this.clock += dt * rate
    const gap = goal - this.clock
    this.clock = Math.abs(gap) > 0.3 * Math.max(1, rate) ? goal : this.clock + gap * (1 - Math.exp(-5 * dt))
    this.clock = Math.min(end.at, Math.max(this.frames[0].at, this.clock))
    const [a, b, t] = this.span()
    const p = a.s.plane
    const q = b.s.plane
    const h = b.at - a.at
    this.time = lerp(a.s.time, b.s.time, t)
    if (h === 0 || Math.hypot(q.x - p.x, q.y - p.y) > 2 + h * 60) {
      Object.assign(this.plane, { x: q.x, y: q.y, angle: q.angle })
      return
    }
    // 静止（暂停、通关余韵）时速度不代表位移，退回线性
    const moving = b.s.time > a.s.time
    this.plane.x = moving
      ? quintic(p.x, p.vx, (q.vx - p.vx) / h, q.x, q.vx, (q.vx - p.vx) / h, h, t)
      : lerp(p.x, q.x, t)
    this.plane.y = moving
      ? quintic(p.y, p.vy, (q.vy - p.vy) / h, q.y, q.vy, (q.vy - p.vy) / h, h, t)
      : lerp(p.y, q.y, t)
    this.plane.angle = p.angle + wrap(q.angle - p.angle) * t
  }

  balloon(i: number): Pose {
    const [a, b, t] = this.span()
    const p = a.s.balloons[i]
    const q = b.s.balloons[i]
    return {
      x: lerp(p.x, q.x, t),
      y: lerp(p.y, q.y, t),
      angle: Math.max(-0.5, Math.min(0.5, (q.ax - lerp(p.x, q.x, t)) / q.r)) * 1.1,
    }
  }

  cloud(i: number, out: Float32Array) {
    const [a, b, t] = this.span()
    const o = i * 4
    // 隐形时换位重生：不跨越插值
    const near = Math.hypot(b.s.clouds[o] - a.s.clouds[o], b.s.clouds[o + 1] - a.s.clouds[o + 1]) < 4
    for (let k = 0; k < 4; k++) out[k] = near ? lerp(a.s.clouds[o + k], b.s.clouds[o + k], t) : b.s.clouds[o + k]
  }

  private span() {
    const f = this.frames
    let i = f.length - 1
    while (i > 0 && f[i - 1].at > this.clock) i--
    const b = f[i]
    const a = f[Math.max(0, i - 1)]
    const h = b.at - a.at
    return [a, b, h > 0 ? Math.min(1, Math.max(0, (this.clock - a.at) / h)) : 1] as const
  }
}
