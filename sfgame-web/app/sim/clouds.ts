import type { FluidLike } from './fluid.ts'
import type { TerrainLike } from './terrain.ts'
import type { WorldBounds } from './types.ts'

export const CLOUD_COUNT = 3
const CLOUD_R_MIN = 4.6
const CLOUD_R_SPAN = 3.3
const ALT_LOW_F = 0.12
const ALT_SPAN_F = 0.28
const DESPAWN_MARGIN = 12
const FADE_ALT = 3
// 消散立即、恢复须越过余量，否则在山边反复闪烁
const FADE_ALT_HYST = 1.5
const EDGE_HYST = 2
const ALPHA_RATE = 1.2
// 完全隐形后才换位重生
const ALPHA_DEAD = 0.005
// 下沉空气绝热增温，云滴蒸发
const DESCEND_MAX = 7
const SPAWN_TRIES = 6
const SPAWN_GAP_K = 1.15

const mulberry32 = (seed: number) => {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// 图外改用天空风：流体域的吸收层是数值边界，不是真的静风
export class Clouds {
  readonly count: number
  x: Float32Array
  y: Float32Array
  radius: Float32Array
  alpha: Float32Array

  private desc: Float32Array
  private fade: Uint8Array
  private world: WorldBounds
  private terrain: TerrainLike
  private rng: () => number
  private tmpAir = { x: 0, y: 0 }
  private tmpSky = { x: 0, y: 0 }

  constructor(levelId: number, world: WorldBounds, terrain: TerrainLike, count = CLOUD_COUNT) {
    this.count = count
    this.world = world
    this.terrain = terrain
    this.rng = mulberry32(Math.imul(levelId, 0x9e3779b1))
    this.x = new Float32Array(count)
    this.y = new Float32Array(count)
    this.radius = new Float32Array(count)
    this.alpha = new Float32Array(count)
    this.desc = new Float32Array(count)
    this.fade = new Uint8Array(count)
    for (let i = 0; i < count; i++) this.respawn(i)
  }

  private respawn(i: number) {
    const { w, h } = this.world
    const rng = this.rng
    const r = CLOUD_R_MIN + rng() * CLOUD_R_SPAN
    let x = 0
    let y = 0
    let bestNear = -1
    for (let t = 0; t < SPAWN_TRIES; t++) {
      const cx = 4 + rng() * (w - 8)
      const cy = Math.max(2, h * (ALT_LOW_F + rng() * ALT_SPAN_F))
      let ok = true
      let near = Infinity
      for (let j = 0; j < this.count; j++) {
        // 跳过自身与未生成邻居（构造期 j>i 的 radius 为 0，参与间距判定会误拒左上角候选）
        if (j === i || this.radius[j] === 0) continue
        const gap = (r + this.radius[j]) * SPAWN_GAP_K
        const d2 = (this.x[j] - cx) ** 2 + (this.y[j] - cy) ** 2
        near = Math.min(near, d2)
        if (d2 < gap * gap) ok = false
      }
      if (ok) {
        x = cx
        y = cy
        break
      }
      if (near > bestNear) {
        bestNear = near
        x = cx
        y = cy
      }
    }
    this.x[i] = x
    this.y[i] = y
    this.radius[i] = r
    this.alpha[i] = 0
    this.desc[i] = rng() * DESCEND_MAX * 0.5
    this.fade[i] = 0
  }

  step(dt: number, fluid: FluidLike) {
    const { w, h } = this.world
    const sky = this.tmpSky
    const air = this.tmpAir
    fluid.sampleVelocity(w * 0.5, h * 0.2, sky)
    for (let i = 0; i < this.count; i++) {
      const x = this.x[i]
      const y = this.y[i]
      if (x >= 0 && x <= w && y >= 0 && y <= h) {
        fluid.sampleVelocity(x, y, air)
      } else {
        air.x = sky.x
        air.y = sky.y
      }
      const dy = air.y * dt
      this.x[i] = x + air.x * dt
      this.y[i] = y + dy
      if (dy > 0) this.desc[i] += dy
      const inBox = x > -DESPAWN_MARGIN && x < w + DESPAWN_MARGIN && y > -DESPAWN_MARGIN && y < h + DESPAWN_MARGIN
      const dist = this.terrain.sample(x, y)
      const alive = inBox && dist > FADE_ALT && this.desc[i] < DESCEND_MAX
      if (this.fade[i] === 0 && !alive) this.fade[i] = 1
      else if (this.fade[i] === 1) {
        const relaxed =
          x > EDGE_HYST - DESPAWN_MARGIN &&
          x < w + DESPAWN_MARGIN - EDGE_HYST &&
          y > EDGE_HYST - DESPAWN_MARGIN &&
          y < h + DESPAWN_MARGIN - EDGE_HYST &&
          dist > FADE_ALT + FADE_ALT_HYST &&
          this.desc[i] < DESCEND_MAX
        if (relaxed) this.fade[i] = 0
      }
      const target = this.fade[i] === 1 ? 0 : 1
      const a = this.alpha[i] + (target - this.alpha[i]) * (1 - Math.exp(-dt * ALPHA_RATE))
      this.alpha[i] = a
      if (a <= ALPHA_DEAD && this.fade[i] === 1) this.respawn(i)
    }
  }
}
