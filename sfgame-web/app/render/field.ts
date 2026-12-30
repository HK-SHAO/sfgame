// 流体场纹理的上传口：重开时场会瞬间归零，这里让旧气团渐渐散去，而不是一帧消失
import { smoother } from '../core/motion.ts'
import { air } from './air.ts'

const FADE_S = 0.8

export class FieldFeed {
  private raw: Uint8Array = new Uint8Array()
  private from: Uint8Array | null = null
  private age = 0
  private dirty = false

  reset(raw: Uint8Array) {
    this.raw = raw
    this.from = null
  }

  // 返回被换下的缓冲
  push(raw: Uint8Array): Uint8Array {
    const old = this.raw
    this.raw = raw
    this.dirty = true
    return old
  }

  // 须在 push 新场之前调用
  cut() {
    this.from = Uint8Array.from(air.uField.value.image.data as Uint8Array)
    this.age = 0
  }

  step(dt: number) {
    if (!this.dirty && !this.from) return
    if (this.from) {
      this.age += dt
      if (this.age >= FADE_S) this.from = null
    }
    this.dirty = false
    this.upload()
  }

  private upload() {
    const shown = air.uField.value.image.data as Uint8Array
    if (shown.length !== this.raw.length) return
    if (this.from) {
      const k = smoother(this.age / FADE_S)
      for (let i = 0; i < shown.length; i++) shown[i] = this.from[i] + (this.raw[i] - this.from[i]) * k + 0.5
    } else shown.set(this.raw)
    air.uField.value.needsUpdate = true
  }
}
