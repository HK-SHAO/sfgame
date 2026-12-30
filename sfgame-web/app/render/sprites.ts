// 玩家放下的冷热精灵：弹出、呼吸、目光追着飞机、按住时缩小、拿走时收起
import { Group, MathUtils, Mesh, type Vector3 } from 'three'
import { Glide, smoother, spring } from '../core/motion.ts'
import { projectOut, type Terrain } from '../sim/terrain.ts'
import type { PressVisual } from '../sim/types.ts'
import type { SourceView } from '../worker/protocol.ts'
import { COLD, HOT } from './air.ts'
import { BEHIND, geo, shade, SINK } from './kit.ts'
import { glowMark, type Mark } from './marks.ts'

// 精灵连同光冠的半径（未缩放）；近地时先缩小再抬离，仍放不下则由地表遮住冠尖
const RADIUS = 1.9
const SIZE_MAX = 1.22
const SIZE_MIN = 0.86

interface Sprite {
  group: Group
  crown: Mesh
  glow: Mark
  hot: boolean
  born: number
  gone: number
  size: number
  turnX: Glide
  turnY: Glide
  held: Glide
}

export class Sprites {
  readonly group = new Group()
  private all = new Map<number, Sprite>()
  private terrain: Terrain | null = null
  private clock = 0

  build(terrain: Terrain) {
    this.terrain = terrain
    for (const id of this.all.keys()) this.drop(id)
  }

  update(dt: number, sources: SourceView[], press: PressVisual | null, eye: Vector3) {
    this.clock += dt
    const t = this.clock
    for (const s of sources) if (!this.all.has(s.id)) this.all.set(s.id, this.make(s))
    for (const [id, v] of this.all) {
      if (v.gone < 0 && !sources.some((s) => s.id === id)) v.gone = t
      const out = v.gone < 0 ? 1 : 1 - smoother((t - v.gone) * 4.5)
      if (out < 1e-3) {
        this.drop(id)
        continue
      }
      const held = v.held.step(press?.kind === 'remove' && press.sourceId === id ? 0.86 : 1, dt, 30)
      const breathe = 1 + Math.sin(t * 2.4 + v.born) * 0.035
      v.group.scale.setScalar(Math.max(1e-3, spring(t - v.born) * out * v.size * breathe * held))
      const dx = eye.x - v.group.position.x
      const dy = eye.y - v.group.position.y
      const d = Math.hypot(dx, dy) + 6
      v.group.rotation.y = v.turnY.step((dx / d) * 0.6, dt, 8)
      v.group.rotation.x = v.turnX.step((-dy / d) * 0.45, dt, 8)
      v.crown.rotation.z += dt * (v.hot ? 0.7 : -0.4)
      v.glow.material.uniforms.uAlpha.value = (0.34 + 0.05 * Math.sin(t * 3 + v.born)) * out
    }
  }

  private make(s: SourceView): Sprite {
    const terrain = this.terrain!
    const hot = s.kind === 'hot'
    const group = new Group()
    const size = MathUtils.clamp(terrain.sample(s.x, s.y) / RADIUS, SIZE_MIN, SIZE_MAX)
    const at = projectOut(terrain, s.x, s.y, RADIUS * size)
    group.position.set(at.x, -at.y - (at.y === s.y ? SINK : 0), BEHIND)
    const crown = shade(hot ? geo.crown() : geo.iceCrown())
    const glow = glowMark()
    glow.material.uniforms.uColor.value.copy(hot ? HOT : COLD)
    glow.position.z = -0.6
    glow.scale.setScalar(3.6)
    group.add(shade(hot ? geo.sun() : geo.ice()), crown, glow)
    this.group.add(group)
    return {
      group,
      crown,
      glow,
      hot,
      size,
      born: this.clock,
      gone: -1,
      turnX: new Glide(),
      turnY: new Glide(),
      held: new Glide(1),
    }
  }

  private drop(id: number) {
    const v = this.all.get(id)!
    v.glow.material.dispose()
    this.group.remove(v.group)
    this.all.delete(id)
  }
}
