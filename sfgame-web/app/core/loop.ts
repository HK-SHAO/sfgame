export interface LoopHandlers {
  advance: (steps: number) => void
  render: (dt: number) => void
  onError?: (error: unknown) => void
}

export const SIM_DT = 1 / 60
// 超出部分丢弃而非欠账，否则降回低倍速后仍要满转还债
export const MAX_STEPS = 24
const MAX_FRAME = 0.25
// 渲染封顶约 120Hz：画面在快照之间插值，高刷屏上更顺；再高只费电
const MIN_RENDER_MS = 1000 / 120 - 1.5

// 定步长：倍速只改每帧步数，单步 dt 恒定，故轨迹与倍速无关
export class GameLoop {
  private handlers: LoopHandlers
  private rafId = 0
  private last = 0
  private lastRender = 0
  private acc = 0
  private running = false
  private rate = 1

  constructor(handlers: LoopHandlers) {
    this.handlers = handlers
  }

  setRate(rate: number) {
    this.rate = rate
  }

  start() {
    if (this.running) return
    this.running = true
    this.last = performance.now()
    this.lastRender = this.last - 1000 / 60
    this.acc = 0
    this.rafId = requestAnimationFrame(this.frame)
  }

  stop() {
    if (!this.running) return
    this.running = false
    cancelAnimationFrame(this.rafId)
  }

  private frame = (now: number) => {
    if (!this.running) return
    const dt = Math.min(MAX_FRAME, Math.max(0, (now - this.last) / 1000))
    this.last = now
    this.acc = Math.min(MAX_STEPS * SIM_DT, this.acc + dt * this.rate)
    // 容差吸收累加误差：60Hz 屏上 acc 会在 1 步边缘抖动，造成 0/2 步交替的卡顿感
    const steps = Math.floor(this.acc / SIM_DT + 0.02)
    try {
      if (steps > 0) {
        this.acc = Math.max(0, this.acc - steps * SIM_DT)
        this.handlers.advance(steps)
      }
      if (now - this.lastRender >= MIN_RENDER_MS) {
        const rdt = Math.min(0.1, (now - this.lastRender) / 1000)
        this.lastRender = now
        this.handlers.render(rdt)
      }
    } catch (e) {
      this.stop()
      if (this.handlers.onError) this.handlers.onError(e)
      else console.error('Game loop failed', e)
      return
    }
    this.rafId = requestAnimationFrame(this.frame)
  }
}
