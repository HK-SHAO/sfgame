// 三重极点临界阻尼跟随：目标可随时跳变，位置、速度、加速度始终连续（C²），无过冲；解析解，步长任意稳定
export class Glide {
  value: number
  velocity = 0
  private accel = 0

  constructor(value = 0) {
    this.value = value
  }

  jump(value: number) {
    this.value = value
    this.velocity = this.accel = 0
  }

  // omega 为角频率（1/s），约 6/omega 秒走完全程
  step(target: number, dt: number, omega: number): number {
    const a = this.value - target
    const b = this.velocity + omega * a
    const c = (this.accel + 2 * omega * b - omega * omega * a) / 2
    const e = Math.exp(-omega * dt)
    const p = a + (b + c * dt) * dt
    const q = b + 2 * c * dt
    this.value = target + p * e
    this.velocity = (q - omega * p) * e
    this.accel = (2 * c - 2 * omega * q + omega * omega * p) * e
    return this.value
  }

  settled(target: number, eps = 1e-3): boolean {
    return Math.abs(this.value - target) < eps && Math.abs(this.velocity) < eps
  }
}

// 最小加加速度曲线：两端速度与加速度皆为零
export const smoother = (t: number) => {
  const x = Math.min(1, Math.max(0, t))
  return x * x * x * (x * (x * 6 - 15) + 10)
}

export const ramp = (x: number, a: number, b: number) => smoother((x - a) / (b - a))
export const mix = (a: number, b: number, t: number) => a + (b - a) * t

// 过所有节点的自然三次样条（C²）→ SVG 路径；x 须递增
export function splinePath(xs: readonly number[], ys: readonly number[]): string {
  const n = xs.length - 1
  if (n < 1) return ''
  const m = slopes(xs, ys)
  const r = (v: number) => Math.round(v * 100) / 100
  let d = `M${r(xs[0])} ${r(ys[0])}`
  for (let i = 0; i < n; i++) {
    const h = (xs[i + 1] - xs[i]) / 3
    d += `C${r(xs[i] + h)} ${r(ys[i] + m[i] * h)} ${r(xs[i + 1] - h)} ${r(ys[i + 1] - m[i + 1] * h)} ${r(xs[i + 1])} ${r(ys[i + 1])}`
  }
  return d
}

function slopes(xs: readonly number[], ys: readonly number[]): number[] {
  const n = xs.length - 1
  const diag: number[] = []
  const rhs: number[] = []
  const upper: number[] = []
  for (let i = 0; i <= n; i++) {
    const l = i > 0 ? 1 / (xs[i] - xs[i - 1]) : 0
    const r = i < n ? 1 / (xs[i + 1] - xs[i]) : 0
    let b = 2 * (l + r)
    let v = 3 * ((i > 0 ? (ys[i] - ys[i - 1]) * l * l : 0) + (i < n ? (ys[i + 1] - ys[i]) * r * r : 0))
    if (i > 0) {
      const w = l / diag[i - 1]
      b -= w * upper[i - 1]
      v -= w * rhs[i - 1]
    }
    diag.push(b)
    rhs.push(v)
    upper.push(r)
  }
  const m = rhs.slice()
  for (let i = n; i >= 0; i--) m[i] = (rhs[i] - (i < n ? upper[i] * m[i + 1] : 0)) / diag[i]
  return m
}

// 定步长快照之间的五次埃尔米特插值：端点位置、速度、加速度全部吻合
export function quintic(
  p0: number,
  v0: number,
  a0: number,
  p1: number,
  v1: number,
  a1: number,
  h: number,
  t: number,
): number {
  const d = p1 - p0
  const V0 = v0 * h
  const V1 = v1 * h
  const A0 = (a0 * h * h) / 2
  const A1 = (a1 * h * h) / 2
  const c3 = 10 * d - 6 * V0 - 4 * V1 - 3 * A0 + A1
  const c4 = -15 * d + 8 * V0 + 7 * V1 + 3 * A0 - 2 * A1
  const c5 = 6 * d - 3 * (V0 + V1) - A0 + A1
  return p0 + t * (V0 + t * (A0 + t * (c3 + t * (c4 + t * c5))))
}

// 冲击包络：峰值 1 出现在 tau 处，起落两端都平滑（起点 C²）
export const pulse = (t: number, tau: number) => (t <= 0 ? 0 : (t / tau) ** 3 * Math.exp(3 * (1 - t / tau)))

// 欠阻尼弹簧的单位阶跃响应：略过冲后落定
export const spring = (t: number, omega = 13, zeta = 0.5) => {
  if (t <= 0) return 0
  const wd = omega * Math.sqrt(1 - zeta * zeta)
  return 1 - Math.exp(-zeta * omega * t) * (Math.cos(wd * t) + ((zeta * omega) / wd) * Math.sin(wd * t))
}
