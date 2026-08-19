// 气球爆裂彩纸：纯计算环形缓冲，无 DOM 依赖可无头测试。
// 事件驱动生成（爆一个撒一把），固定容量零分配——高频连爆时最旧粒子被覆盖（视觉无损）
const CAP = 256
const GRAVITY = 3.2

export class Bursts {
  readonly x = new Float32Array(CAP)
  readonly y = new Float32Array(CAP)
  private vx = new Float32Array(CAP)
  private vy = new Float32Array(CAP)
  private age = new Float32Array(CAP)
  private life = new Float32Array(CAP)
  readonly cr = new Float32Array(CAP)
  readonly cg = new Float32Array(CAP)
  readonly cb = new Float32Array(CAP)
  private cursor = 0

  // 爆裂撒屑：沿周向随机飞出（气球皮炸开的形态），速度带随机、颜色取自气球
  spawn(px: number, py: number, r: number, color: readonly [number, number, number]) {
    const n = 14
    for (let k = 0; k < n; k++) {
      const i = this.cursor
      this.cursor = (this.cursor + 1) % CAP
      const a = (Math.PI * 2 * (k + Math.random() * 0.6)) / n
      const sp = 6 + Math.random() * 9
      this.x[i] = px + Math.cos(a) * r * 0.5
      this.y[i] = py + Math.sin(a) * r * 0.5
      this.vx[i] = Math.cos(a) * sp
      this.vy[i] = Math.sin(a) * sp - 2
      this.age[i] = 0
      this.life[i] = 0.45 + Math.random() * 0.35
      this.cr[i] = color[0]
      this.cg[i] = color[1]
      this.cb[i] = color[2]
    }
  }

  step(dt: number) {
    for (let i = 0; i < CAP; i++) {
      if (this.age[i] >= this.life[i]) continue
      this.age[i] += dt
      this.vy[i] += GRAVITY * dt
      this.x[i] += this.vx[i] * dt
      this.y[i] += this.vy[i] * dt
    }
  }

  clear() {
    this.age.fill(1)
    this.life.fill(0)
    this.cursor = 0
  }

  // 存活比例 alpha（1 → 0）：渲染淡出与尺寸收缩共用；life=0（未生成/已清空）恒 0 免 0/0
  retention(i: number): number {
    const l = this.life[i]
    return l > 0 ? Math.max(0, 1 - this.age[i] / l) : 0
  }

  get capacity() {
    return CAP
  }
}
