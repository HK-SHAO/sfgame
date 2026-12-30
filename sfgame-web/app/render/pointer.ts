// 指针在场景里的样子：悬停准星与按压进度，进退都渐变
import { Group, MathUtils, Color } from 'three'
import { Glide } from '../core/motion.ts'
import { LONG_PRESS_MS, type PressVisual, type Vec2 } from '../sim/types.ts'
import { COLD, HOT } from './air.ts'
import { hoverMark, pressMark } from './marks.ts'

const WHITE = new Color(0xffffff)
const HOVER_ALPHA = 0.55

export class Pointer {
  readonly group = new Group()
  private ring = pressMark()
  private dot = hoverMark()
  private pressed = new Glide()
  private hovered = new Glide()

  constructor() {
    this.dot.scale.setScalar(1.7)
    this.dot.material.uniforms.uColor.value.copy(WHITE)
    this.group.add(this.ring, this.dot)
  }

  update(dt: number, press: PressVisual | null, hover: Vec2 | null) {
    const ring = this.ring.material.uniforms
    if (press) {
      const k = Math.min(1, (performance.now() - press.start) / LONG_PRESS_MS)
      const remove = press.kind === 'remove'
      const [from, to] = press.source === 'cold' ? [COLD, HOT] : [HOT, COLD]
      this.ring.position.set(press.x, -press.y, 1)
      this.ring.scale.setScalar(remove ? 3 : 2.5)
      ring.uK.value = remove ? 1 : k
      if (remove) ring.uColor.value.copy(WHITE)
      else ring.uColor.value.copy(from).lerp(to, MathUtils.smoothstep(k, 0.55, 1))
    }
    ring.uAlpha.value = this.pressed.step(press ? 1 : 0, dt, press ? 48 : 22)
    this.ring.visible = this.pressed.value > 0.01
    if (hover) this.dot.position.set(hover.x, -hover.y, 1)
    this.dot.material.uniforms.uAlpha.value = this.hovered.step(hover && !press ? HOVER_ALPHA : 0, dt, 22)
    this.dot.visible = this.hovered.value > 0.01
  }
}
