// 纸飞机与它的影子：飞行姿态、贴地避让、起飞与收场
import { Group, MathUtils, Mesh, Vector3 } from 'three'
import { Glide, ramp, smoother } from '../core/motion.ts'
import type { Terrain } from '../sim/terrain.ts'
import { paintMaterial } from './air.ts'
import { pose, shade } from './kit.ts'
import { glowMark } from './marks.ts'
import type { Pose } from './playback.ts'
import { planeGeometry } from './shapes.ts'

const SCALE = 1.6
const ROLL = 0.95
// 贴地时机翼摊平，免得下侧翼尖扎进地里
const ROLL_FLAT = 0.24
const NOSE = 1.95 * SCALE
const TAIL = -1.35 * SCALE
const SKIN = 0.62
const GHOST_ALPHA = 0.34

export class Plane {
  readonly group = new Group()
  readonly at = new Vector3()
  private body: Mesh
  // 重开时留在原地收小的旧机，与从起点长出的新机交接
  private husk: Mesh
  private glow = glowMark()
  private ghost: Mesh
  private ghostMat = paintMaterial()
  private ghostAt: Pose = { x: 0, y: 0, angle: 0 }
  private ghostShown = new Glide()
  private terrain: Terrain | null = null
  private roll = new Glide(ROLL)
  private bank = new Glide()
  private lift = { x: new Glide(), y: new Glide(), a: new Glide() }
  private lastAngle = Number.NaN
  private clock = 0
  private born = 0

  constructor() {
    this.body = shade(planeGeometry(0xff7a4d))
    this.husk = shade(this.body.geometry)
    this.husk.visible = false
    this.glow.scale.setScalar(4.2)
    this.ghostMat.transparent = true
    this.ghostMat.depthWrite = false
    this.ghost = new Mesh(this.body.geometry, this.ghostMat)
    this.ghost.scale.setScalar(SCALE)
    this.ghost.renderOrder = 9
    this.ghost.visible = false
    this.group.add(this.body, this.husk, this.glow, this.ghost)
  }

  build(terrain: Terrain, tint: number) {
    this.terrain = terrain
    this.glow.material.uniforms.uColor.value.set(tint)
    this.husk.visible = false
    this.ghostShown.jump(0)
    this.begin()
  }

  respawn() {
    this.husk.position.copy(this.body.position)
    this.husk.quaternion.copy(this.body.quaternion)
    this.husk.userData.size = this.body.scale.x
    this.husk.visible = true
    this.begin()
  }

  private begin() {
    this.born = this.clock
    this.lastAngle = Number.NaN
    for (const g of [this.lift.x, this.lift.y, this.lift.a, this.bank]) g.jump(0)
  }

  update(dt: number, at: Pose) {
    this.clock += dt
    const age = this.clock - this.born
    const { x, y, angle } = at
    let turn = Number.isNaN(this.lastAngle) ? 0 : angle - this.lastAngle
    turn -= Math.PI * 2 * Math.round(turn / (Math.PI * 2))
    this.lastAngle = angle
    this.bank.step(MathUtils.clamp((turn / Math.max(dt, 1e-3)) * 0.22, -0.6, 0.6), dt, 14)
    const flat = 1 - ramp(this.terrain!.sample(x, y), 0.8, 3.4)
    // 机背恒朝镜头：左右转向时绕机身轴翻滚，而非上下颠倒
    const tilt = ROLL + (ROLL_FLAT - ROLL) * flat
    this.roll.step(Math.cos(angle) >= 0 ? tilt : Math.PI - tilt, dt, 16)
    this.clear(x, y, angle, dt)
    const t = this.clock
    const flutter = (Math.sin(t * 6.1) * 0.05 + Math.sin(t * 9.7) * 0.03) * (1 - flat)
    this.body.position.set(x + this.lift.x.value, -(y + this.lift.y.value), 0.25)
    this.at.copy(this.body.position)
    pose(this.body, angle + this.lift.a.value, this.roll.value + this.bank.value * (1 - flat) + flutter)
    const grown = smoother(age * 2.2)
    this.body.scale.setScalar(SCALE * Math.max(1e-3, grown))
    this.glow.position.set(this.at.x, this.at.y, -0.5)
    this.glow.material.uniforms.uAlpha.value = 0.22 * grown
    if (this.husk.visible) {
      const left = 1 - smoother(age * 2.8)
      this.husk.visible = left > 0
      this.husk.scale.setScalar(Math.max(1e-3, (this.husk.userData.size as number) * left))
    }
  }

  // 影子贴着本机时淡尽，不叠成重影；轨迹跳变（重开）时先在原处淡出再换位
  setGhost(at: Pose | null, dt: number) {
    const g = this.ghostAt
    const jumped = at !== null && Math.hypot(at.x - g.x, at.y - g.y) > 3
    const hidden = this.ghostShown.value < 0.02
    if (at && (!jumped || hidden)) Object.assign(g, at)
    const apart = ramp(Math.hypot(g.x - this.at.x, g.y + this.at.y), 1.2, 4.5)
    const shown = this.ghostShown.step(at && (!jumped || hidden) ? apart : 0, dt, 14)
    this.ghost.visible = shown > 0.01
    this.ghostMat.opacity = GHOST_ALPHA * shown
    this.ghost.position.set(g.x, -g.y, -0.4)
    pose(this.ghost, g.angle, Math.cos(g.angle) >= 0 ? ROLL : Math.PI - ROLL)
  }

  // 物理里飞机是一个点，画面里有三单位长：让机头机尾都停在地表之外，求出所需的平移与俯仰
  private clear(x: number, y: number, angle: number, dt: number) {
    const t = this.terrain!
    const ux = Math.cos(angle)
    const uy = Math.sin(angle)
    const n = { x: 0, y: 0 }
    const need = (s: number) => {
      const px = x + ux * s
      const py = y + uy * s
      const deep = Math.max(0, SKIN - t.sample(px, py))
      t.normal(px, py, n)
      return { across: (-n.x * uy + n.y * ux) * deep, along: (n.x * ux + n.y * uy) * deep }
    }
    const a = need(NOSE)
    const b = need(TAIL)
    const spin = MathUtils.clamp((a.across - b.across) / (NOSE - TAIL), -0.7, 0.7)
    const across = MathUtils.clamp(a.across - spin * NOSE, -2, 2)
    const along = MathUtils.clamp((a.along + b.along) / 2, -1.5, 1.5)
    this.lift.x.step(ux * along - uy * across, dt, 26)
    this.lift.y.step(uy * along + ux * across, dt, 26)
    this.lift.a.step(spin, dt, 26)
  }
}
