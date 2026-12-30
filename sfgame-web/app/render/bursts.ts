// 一次性粒子（纯计算环形缓冲）：彩纸、火花、冲击环。固定容量零分配，超量覆盖最旧
const BURST_CAP = 640

export const SHAPE = { dot: 0, chip: 1, ring: 2 } as const

export interface Spray {
  x: number
  y: number
  z?: number
  n: number
  shape: (typeof SHAPE)[keyof typeof SHAPE]
  colors: readonly (readonly [number, number, number])[]
  speed: [number, number]
  size: [number, number]
  life: [number, number]
  gravity?: number
  drag?: number
  // 发射锥：朝向与半角（弧度，场景坐标 y 向上）；缺省全向
  dir?: number
  cone?: number
}

export class Bursts {
  readonly position = new Float32Array(BURST_CAP * 3)
  readonly color = new Float32Array(BURST_CAP * 3)
  // x = 尺寸，y = 剩余比例，z = 形状，w = 自旋相位
  readonly look = new Float32Array(BURST_CAP * 4)
  private vel = new Float32Array(BURST_CAP * 3)
  private life = new Float32Array(BURST_CAP)
  private left = new Float32Array(BURST_CAP)
  private gravity = new Float32Array(BURST_CAP)
  private drag = new Float32Array(BURST_CAP)
  private cursor = 0
  private pending = false
  alive = 0

  spawn(s: Spray, rand: () => number = Math.random) {
    this.pending = true
    const between = ([a, b]: [number, number]) => a + (b - a) * rand()
    for (let k = 0; k < s.n; k++) {
      const i = this.cursor
      this.cursor = (i + 1) % BURST_CAP
      const a =
        s.dir === undefined ? (Math.PI * 2 * (k + rand() * 0.7)) / s.n : s.dir + (rand() * 2 - 1) * (s.cone ?? 0.4)
      const sp = between(s.speed)
      this.position.set([s.x, s.y, s.z ?? 0], i * 3)
      this.vel.set([Math.cos(a) * sp, Math.sin(a) * sp, (rand() - 0.35) * sp * 0.7], i * 3)
      this.color.set(s.colors[Math.floor(rand() * s.colors.length)], i * 3)
      this.life[i] = this.left[i] = between(s.life)
      this.gravity[i] = s.gravity ?? 0
      this.drag[i] = s.drag ?? 1.5
      this.look.set([between(s.size), 1, s.shape, rand() * 6.28], i * 4)
    }
  }

  step(dt: number) {
    if (!this.pending && !this.alive) return
    this.pending = false
    this.alive = 0
    for (let i = 0; i < BURST_CAP; i++) {
      if (this.left[i] <= 0) continue
      this.left[i] = Math.max(0, this.left[i] - dt)
      if (this.left[i] > 0) this.alive++
      const k = Math.max(0, 1 - this.drag[i] * dt)
      const o = i * 3
      this.vel[o] *= k
      this.vel[o + 1] = this.vel[o + 1] * k - this.gravity[i] * dt
      this.vel[o + 2] *= k
      for (let c = 0; c < 3; c++) this.position[o + c] += this.vel[o + c] * dt
      this.look[i * 4 + 1] = this.left[i] / this.life[i]
      this.look[i * 4 + 3] += dt * 7
    }
  }

  clear() {
    this.pending = false
    this.left.fill(0)
    for (let i = 0; i < BURST_CAP; i++) this.look[i * 4 + 1] = 0
    this.alive = 0
  }
}
