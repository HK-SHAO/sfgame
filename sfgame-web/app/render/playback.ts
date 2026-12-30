// 放映（纯计算）：模拟以固定步长出快照，画面按自己的时钟在快照之间取样——
// 帧率、倍速与线程抖动都不再体现为跳动。显示落后模拟约一批步数
import { hermite, quintic } from '../core/motion.ts'
import type { FrameSnapshot } from '../worker/protocol.ts'

const DT = 1 / 60
const KEEP = 6
// 校时回路：先滤波再牵引（临界阻尼）。直接按落差牵引，每来一份快照时钟就会忽快忽慢
const SENSE = 10
const PULL = 2.5

export interface Pose {
  x: number
  y: number
  angle: number
}

const wrap = (a: number) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2))
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const clamp1 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)

export class Playback {
  private frames: { at: number; s: FrameSnapshot }[] = []
  private interval?: ReturnType<Playback['findSpan']>
  private clock = 0
  private lag = 0
  private batch = 1
  readonly plane: Pose = { x: 0, y: 0, angle: 0 }
  // 当前显示时刻对应的模拟时间
  time = 0

  // 返回 true = 时间倒流（重开），画面应切断
  push(s: FrameSnapshot, steps: number): boolean {
    this.interval = undefined
    const last = this.frames.at(-1)
    const cut = last !== undefined && s.time < last.s.time
    if (cut) this.frames = []
    const from = this.frames.at(-1)
    if (!from) {
      this.frames.push({ at: 0, s })
      this.clock = 0
      this.lag = 0
    } else if (steps === 0) from.s = s
    else {
      this.batch = steps
      this.frames.push({ at: from.at + steps * DT, s })
      if (this.frames.length > KEEP) this.frames.shift()
    }
    return cut
  }

  clear() {
    this.interval = undefined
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
    if (Math.abs(gap) > 0.3 * Math.max(1, rate)) {
      this.clock = goal
      this.lag = 0
    } else {
      this.lag += (gap - this.lag) * (1 - Math.exp(-SENSE * dt))
      this.clock += this.lag * (1 - Math.exp(-PULL * dt))
    }
    this.clock = Math.min(end.at, Math.max(this.frames[0].at, this.clock))
    this.interval = this.findSpan()
    const [a, b, t] = this.interval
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
    this.plane.angle = p.angle + this.through((f) => wrap(f.plane.angle - p.angle))
  }

  balloon(i: number): Pose {
    const { r } = this.latest!.balloons[i]
    const x = this.through((f) => f.balloons[i].x)
    const y = this.through((f) => f.balloons[i].y)
    const ax = this.latest!.balloons[i].ax
    return { x, y, angle: Math.max(-0.5, Math.min(0.5, (ax - x) / r)) * 1.1 }
  }

  cloud(i: number, out: Float32Array) {
    const [a, b, , before] = this.span()
    const o = i * 4
    const p = a.s.clouds
    const q = b.s.clouds
    // 隐形时换位重生：不跨越插值
    const near = Math.hypot(q[o] - p[o], q[o + 1] - p[o + 1]) < 4
    for (let k = 0; k < 4; k++) {
      const j = o + k
      out[k] = near ? this.interpolate(p[j], q[j], before?.s.clouds[j]) : q[j]
    }
  }

  private through(read: (s: FrameSnapshot) => number): number {
    const [a, b, , before] = this.span()
    return this.interpolate(read(a.s), read(b.s), before ? read(before.s) : undefined)
  }

  // 后向差分不改动已经画过的一段，随机抖动的快照仍能接上前一帧速度。
  private interpolate(p: number, q: number, previous?: number) {
    const [a, b, t, before] = this.span()
    const h = b.at - a.at
    if (h === 0) return q
    const was =
      before && previous !== undefined && Math.abs(p - previous) < 2 ? ((p - previous) * h) / (a.at - before.at) : q - p
    return hermite(p, was, q, q - p, t)
  }

  private span() {
    return (this.interval ??= this.findSpan())
  }

  private findSpan() {
    const f = this.frames
    let i = f.length - 1
    while (i > 0 && f[i - 1].at > this.clock) i--
    const b = f[i]
    const a = f[Math.max(0, i - 1)]
    const h = b.at - a.at
    return [a, b, h > 0 ? clamp1((this.clock - a.at) / h) : 1, i > 1 ? f[i - 2] : null] as const
  }
}
