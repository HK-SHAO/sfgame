// 玩法物件：飞机、冷热精灵、站点、风扇、气球、光羽、风环、云。几何与材质全局共享，换关只重建网格
import {
  Color,
  Group,
  InstancedMesh,
  MathUtils,
  Mesh,
  Object3D,
  PlaneGeometry,
  Quaternion,
  Vector3,
  type BufferGeometry,
  type Material,
} from 'three'
import { Glide, pulse, ramp, smoother, spring } from '../core/motion.ts'
import { projectOut, type Terrain } from '../sim/terrain.ts'
import type { Playback } from './playback.ts'
import type { FrameSnapshot, LevelView, SourceView } from '../sim/worker-protocol.ts'
import { fanDirection } from '../game/simulation.ts'
import { GOAL_LIFT, LONG_PRESS_MS, type PressVisual, type Vec2 } from '../sim/types.ts'
import { COLD, HOT, paintMaterial } from './air.ts'
import {
  balloonBody,
  campfire,
  cloudGeometry,
  fanBlades,
  fanHousing,
  featherGeometry,
  flame,
  iceBody,
  iceCrown,
  iceShrine,
  isletGeometry,
  paint,
  planeGeometry,
  poleGeometry,
  postGeometry,
  ringGeometry,
  sunBody,
  sunCrown,
} from './shapes.ts'
import { beamMark, glowMark, goalMark, hoverMark, pressMark, type Mark } from './marks.ts'
import type { Theme } from './themes.ts'

export const BALLOON_COLORS = [0xff6b6b, 0xffb84d, 0x4ecdc4, 0x9b7bff, 0xff8ac2, 0x5aa9ff]
const PLANE_SCALE = 1.6
const ROLL = 0.95
// 贴地时机翼摊平，免得下侧翼尖扎进地里
const ROLL_FLAT = 0.24
const NOSE = 1.95 * PLANE_SCALE
const TAIL = -1.35 * PLANE_SCALE
const SKIN = 0.62
// 精灵连同光冠的半径（未缩放）；近地时先缩小再抬离，仍放不下则由地表遮住冠尖
const SPRITE_R = 1.9
const SPRITE_SCALE = 1.22
const SPRITE_MIN = 0.86
// 飞机独占 z=0 航道：可穿越的装置一律退到其后；下移量抵消俯角带来的视差，屏幕位置仍对准物理位置
const BEHIND = -2.8
const SINK = 0.54
// 远云只在山峦层与层之间的空隙里飘
const FAR_BANDS = [
  [-27, -34],
  [-70, -80],
]
const VISITED = 0xffd257

const lazy = <T>(make: () => T) => {
  let v: T | undefined
  return () => (v ??= make())
}
const geo = {
  sun: lazy(sunBody),
  crown: lazy(sunCrown),
  ice: lazy(iceBody),
  iceCrown: lazy(iceCrown),
  fire: lazy(campfire),
  flame: lazy(flame),
  shrine: lazy(iceShrine),
  fan: lazy(fanHousing),
  blades: lazy(fanBlades),
  feather: lazy(featherGeometry),
  ring: lazy(ringGeometry),
  pole: lazy(poleGeometry),
  cloud: lazy(cloudGeometry),
  post: lazy(postGeometry),
  balloon: BALLOON_COLORS.map((c) => lazy(() => balloonBody(c))),
}

const solid = lazy(() => paintMaterial())
const shade = (g: BufferGeometry, m: Material = solid()) => {
  const mesh = new Mesh(g, m)
  mesh.castShadow = true
  return mesh
}

const Z = new Vector3(0, 0, 1)
const axis = new Vector3()
const qa = new Quaternion()
const qb = new Quaternion()
const X = new Vector3(1, 0, 0)

// 旗面：迎风展开、无风下垂，全部来自当地流体速度
const cloth = lazy(() => {
  const g = new PlaneGeometry(2.7, 1.7, 9, 3)
  g.translate(1.35, 0, 0)
  return paint(g, 0xffffff, 0.35)
})
const clothMaterial = (color: Color) =>
  paintMaterial({
    facet: true,
    uniforms: { uFlag: { value: color } },
    vertexBody: /* glsl */ `
vec4 pole = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
vec3 blow = airAt(pole.xy);
float pull = blow.x / (abs(blow.x) + 0.7);
float open = clamp(abs(pull) * 1.35, 0.22, 1.0);
float k = transformed.x;
float wave = sin(k * 2.6 - uTime * (4.0 + abs(blow.x) * 1.6) + transformed.y) * k * 0.13;
wp4 = vec4(pole.x + sign(pull + 1e-4) * k * open, pole.y + transformed.y - k * (1.0 - open) * 1.05 + wave * 0.5, pole.z + wave + 0.1, 1.0);`,
    fragmentHead: 'uniform vec3 uFlag;',
    fragmentColor: 'diffuseColor.rgb = uFlag;',
  })

interface Goal {
  group: Group
  ring: Mark
  beam: Mark
  flag: Color
  done: Glide
  rise: Glide
}

interface Sprite {
  group: Group
  crown: Mesh
  glow: Mark
  kind: 'hot' | 'cold'
  born: number
  gone: number
  size: number
  turnX: Glide
  turnY: Glide
  held: Glide
}

export class Actors {
  readonly group = new Group()
  readonly planeAt = new Vector3()
  private level = new Group()
  private plane: Mesh
  private planeGlow = glowMark()
  private ghost: Mesh
  private terrain: Terrain | null = null
  private islets = new Map<Theme, BufferGeometry>()
  private islet!: BufferGeometry
  private roll = new Glide(ROLL)
  private bank = new Glide()
  private lift = { x: new Glide(), y: new Glide(), a: new Glide() }
  private lastAngle = 0
  private born = 0
  private goals: Goal[] = []
  private sprites = new Map<number, Sprite>()
  private fans: { group: Group; blades: Mesh; def: LevelView['fans'][number] }[] = []
  private flames: Mesh[] = []
  private shrines: Mesh[] = []
  private balloons: Mesh[] = []
  private feathers: { mesh: Mesh; glow: Mark; taken: number }[] = []
  private rings: { mesh: Mesh; glow: Mark; kicked: number }[] = []
  private cloudAt = new Float32Array(4)
  private clouds: InstancedMesh | null = null
  private farClouds: InstancedMesh | null = null
  private press = pressMark()
  private hover = hoverMark()
  private clock = 0
  private goalColor = new Color()
  private o = new Object3D()

  constructor() {
    this.plane = shade(planeGeometry(0xff7a4d))
    this.plane.scale.setScalar(PLANE_SCALE)
    this.planeGlow.scale.setScalar(4.2)
    const ghostMat = paintMaterial()
    ghostMat.transparent = true
    ghostMat.opacity = 0.3
    ghostMat.depthWrite = false
    this.ghost = new Mesh(this.plane.geometry, ghostMat)
    this.ghost.scale.setScalar(PLANE_SCALE)
    this.ghost.renderOrder = 9
    for (const m of [this.plane, this.ghost, this.press, this.hover]) m.visible = false
    this.group.add(this.level, this.plane, this.planeGlow, this.ghost, this.press, this.hover)
  }

  build(view: LevelView, th: Theme, terrain: Terrain) {
    this.terrain = terrain
    const islet = this.islets.get(th) ?? isletGeometry(th.rock[0], th.grass[1], th.grass[0])
    this.islets.set(th, islet)
    this.islet = islet
    this.born = this.clock
    for (const c of [this.clouds, this.farClouds]) c?.dispose()
    this.level.traverse((m) => {
      if (m instanceof Mesh && (m.userData.owned as boolean)) (m.material as Material).dispose()
    })
    this.level.clear()
    this.sprites.clear()
    this.goals = []
    this.fans = []
    this.flames = []
    this.shrines = []
    this.balloons = []
    this.feathers = []
    this.rings = []
    this.clouds = this.farClouds = null
    this.goalColor.set(th.goal)
    this.planeGlow.material.uniforms.uColor.value.set(th.wind)
    this.plane.visible = true

    for (const g of view.goals) this.level.add(this.makeGoal(g))
    for (const s of view.fixedSources) this.level.add(this.makeStation(s))
    for (const f of view.fans) {
      const group = new Group()
      group.position.set(f.x, -f.y - SINK, BEHIND)
      const blades = shade(geo.blades())
      group.add(shade(geo.fan()), blades)
      this.level.add(this.support(f.x, f.y, 1.9))
      this.fans.push({ group, blades, def: f })
      this.level.add(group)
    }
    for (const f of view.feathers) {
      const mesh = shade(geo.feather())
      mesh.position.set(f.x, -f.y, 0)
      const glow = this.own(glowMark())
      glow.position.set(f.x, -f.y, -0.3)
      glow.material.uniforms.uColor.value.set(0xffc94a)
      this.feathers.push({ mesh, glow, taken: -1 })
      this.level.add(mesh, glow)
    }
    for (const r of view.rings) {
      const mesh = shade(geo.ring())
      mesh.position.set(r.x, -r.y, 0)
      aim(mesh, r.dir, 0.72)
      const glow = this.own(glowMark())
      glow.position.set(r.x, -r.y, -0.4)
      glow.material.uniforms.uColor.value.set(0x57e8ff)
      this.rings.push({ mesh, glow, kicked: -9 })
      this.level.add(mesh, glow)
    }
    this.farClouds = this.cloudMesh(12)
    this.level.add(this.farClouds)
    this.farClouds.userData.world = view.world
  }

  // 重开：旧机淡出由尾迹残影承担，新机从零长出
  respawn() {
    this.born = this.clock
    for (const g of [this.lift.x, this.lift.y, this.lift.a, this.bank]) g.jump(0)
  }

  update(dt: number, show: Playback, snap: FrameSnapshot, press: PressVisual | null, hover: Vec2 | null) {
    this.clock += dt
    const t = this.clock
    this.movePlane(dt, show)
    this.moveSprites(dt, snap.sources, press)
    snap.balloons.forEach((b, i) => this.moveBalloon(show.balloon(i), b.r, b.alive, i))

    this.goals.forEach((g, i) => {
      const done = g.done.step(snap.visited[i] ? 1 : 0, dt, 12)
      const open = snap.goalsRevealed ? 1 : 0
      if (Number.isNaN(g.rise.value)) g.rise.jump(open)
      const risen = g.rise.step(open, dt, 12)
      const shown = 0.3 + 0.7 * risen
      g.flag.copy(this.goalColor).lerp(TMP.set(VISITED), done)
      g.ring.material.uniforms.uAlpha.value = (1 - done * 0.75) * shown
      g.ring.material.uniforms.uK.value = risen
      g.beam.material.uniforms.uAlpha.value = (1 - done) * g.rise.value
      g.group.scale.y = 0.55 + 0.45 * risen
    })
    for (const f of this.fans) {
      aim(f.group, fanDirection(f.def, show.time), 0.6)
      f.blades.rotation.z -= dt * (5 + f.def.power * 0.35)
    }
    this.flames.forEach((m, i) => {
      const k = 1 + 0.13 * Math.sin(t * 11 + i) + 0.08 * Math.sin(t * 17.3 + i * 2)
      m.scale.set(2 - k, k * 1.05, 2 - k)
      m.rotation.y = Math.sin(t * 3 + i) * 0.4
    })
    this.shrines.forEach((m, i) => {
      m.rotation.y = t * 0.6
      m.position.y = m.userData.y + Math.sin(t * 1.5 + i) * 0.18
    })
    this.feathers.forEach((f, i) => {
      if (snap.feathers[i] && f.taken < 0) f.taken = t
      else if (!snap.feathers[i]) f.taken = -1
      const k = f.taken < 0 ? 1 : 1 - smoother((t - f.taken) * 2.6)
      f.mesh.visible = f.glow.visible = k > 0
      f.mesh.scale.setScalar(0.95 * k * (1 + (1 - k) * 1.4))
      f.mesh.rotation.set(0.12, t * 1.7 + i * 2 + (1 - k) * 8, 0.35 + Math.sin(t * 1.3 + i) * 0.12)
      f.mesh.position.y = f.glow.position.y + Math.sin(t * 1.8 + i * 1.7) * 0.25
      f.glow.scale.setScalar(3.1 + Math.sin(t * 2.6 + i) * 0.3)
      f.glow.material.uniforms.uAlpha.value = 0.5 * k
    })
    for (const r of this.rings) {
      const kick = pulse(t - r.kicked, 0.16)
      r.mesh.rotateZ(dt * (0.7 + kick * 9))
      r.mesh.scale.setScalar(1 + kick * 0.35)
      r.glow.scale.setScalar(4.4 + kick * 3)
      r.glow.material.uniforms.uAlpha.value = 0.28 + kick * 0.6
    }
    this.moveClouds(show, snap.clouds.length / 4)
    this.moveMarks(press, hover, snap)
  }

  setGhost(at: { x: number; y: number; angle: number } | null) {
    this.ghost.visible = at !== null
    if (!at) return
    this.ghost.position.set(at.x, -at.y, -0.4)
    this.pose(this.ghost, at.angle, Math.cos(at.angle) >= 0 ? ROLL : Math.PI - ROLL)
  }

  kickRing(i: number) {
    const r = this.rings[i]
    if (r) r.kicked = this.clock
  }

  private own(m: Mark): Mark {
    m.userData.owned = true
    return m
  }

  private makeGoal(g: LevelView['goals'][number]): Group {
    const root = new Group()
    const group = new Group()
    group.position.set(g.x, -g.anchorY, -1.9)
    const flag = new Color()
    const flagMesh = new Mesh(cloth(), clothMaterial(flag))
    flagMesh.userData.owned = true
    flagMesh.position.set(0.12, 3.85, 0)
    flagMesh.frustumCulled = false
    group.add(shade(geo.pole()), flagMesh)
    const ring = this.own(goalMark())
    ring.position.set(g.x, -(g.anchorY - GOAL_LIFT), 1.9)
    ring.scale.setScalar(g.r)
    ring.material.uniforms.uR.value = g.r
    ring.material.uniforms.uColor.value = this.goalColor
    const beam = this.own(beamMark())
    beam.position.set(g.x, -g.anchorY + 8, -1.2)
    beam.scale.set(g.r * 0.62, 9, 1)
    beam.material.uniforms.uColor.value = this.goalColor
    root.add(group, ring, beam)
    this.goals.push({ group, ring, beam, flag, done: new Glide(), rise: new Glide(NaN) })
    return root
  }

  private makeStation(s: SourceView): Group {
    const g = new Group()
    g.position.set(s.x, -s.y - SINK, BEHIND)
    const hot = s.kind === 'hot'
    const glow = this.own(glowMark())
    glow.material.uniforms.uColor.value.copy(hot ? HOT : COLD)
    glow.material.uniforms.uAlpha.value = 0.55
    glow.scale.setScalar(5.2)
    glow.position.set(0, 0.3, -0.4)
    // 底座高出地表则坐在浮石上，低于地表则整体上移到地面
    const below = this.drop(s.x, s.y) - SINK
    if (below > 2.4) {
      const base = shade(this.islet)
      base.position.set(0, hot ? -1.25 : -1.75, 0)
      g.add(base)
    } else g.position.y += Math.max(0, (hot ? 1.4 : 1.7) - below)
    g.add(glow)
    if (hot) {
      const f = shade(geo.flame())
      f.position.y = -1.1
      const logs = shade(geo.fire())
      logs.position.y = -1.3
      this.flames.push(f)
      g.add(logs, f)
    } else {
      const c = shade(geo.shrine())
      c.position.y = c.userData.y = 0.3
      this.shrines.push(c)
      g.add(c)
    }
    return g
  }

  private drop(x: number, y: number): number {
    for (let d = 0; d < 24; d += 0.2) if (this.terrain!.sample(x, y + d) <= 0) return d
    return Infinity
  }

  // 悬空装置的支撑：近地立杆，离地远则配浮石
  private support(x: number, y: number, under: number): Group {
    const g = new Group()
    const gap = this.drop(x, y) - under - SINK
    if (gap <= 0) return g
    const tall = gap < 12
    const post = shade(geo.post())
    post.position.set(x, -y - under - SINK, BEHIND - 0.1)
    post.scale.y = tall ? gap + 0.4 : 0.9
    g.add(post)
    if (!tall) {
      const base = shade(this.islet)
      base.position.set(x, -y - under - 0.8 - SINK, BEHIND - 0.1)
      base.scale.setScalar(0.8)
      g.add(base)
    }
    return g
  }

  private pose(m: Mesh, angle: number, roll: number) {
    m.quaternion.copy(qa.setFromAxisAngle(Z, -angle)).multiply(qb.setFromAxisAngle(X, roll))
  }

  private movePlane(dt: number, show: Playback) {
    const { x, y, angle } = show.plane
    let turn = angle - this.lastAngle
    turn -= Math.PI * 2 * Math.round(turn / (Math.PI * 2))
    this.lastAngle = angle
    this.bank.step(MathUtils.clamp((turn / Math.max(dt, 1e-3)) * 0.22, -0.6, 0.6), dt, 14)
    const t = this.terrain!
    const flat = 1 - ramp(t.sample(x, y), 0.8, 3.4)
    // 机背恒朝镜头：左右转向时绕机身轴翻滚，而非上下颠倒
    const tilt = ROLL + (ROLL_FLAT - ROLL) * flat
    this.roll.step(Math.cos(angle) >= 0 ? tilt : Math.PI - tilt, dt, 16)
    this.clear(x, y, angle, dt)
    const flutter = (Math.sin(this.clock * 6.1) * 0.05 + Math.sin(this.clock * 9.7) * 0.03) * (1 - flat)
    this.plane.position.set(x + this.lift.x.value, -(y + this.lift.y.value), 0.25)
    this.planeAt.copy(this.plane.position)
    this.pose(this.plane, angle + this.lift.a.value, this.roll.value + this.bank.value * (1 - flat) + flutter)
    this.plane.scale.setScalar(PLANE_SCALE * Math.max(1e-3, smoother((this.clock - this.born) * 2.2)))
    this.planeGlow.position.set(this.plane.position.x, this.plane.position.y, -0.5)
    this.planeGlow.material.uniforms.uAlpha.value = 0.22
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

  private moveSprites(dt: number, sources: SourceView[], press: PressVisual | null) {
    const t = this.clock
    for (const s of sources) {
      let v = this.sprites.get(s.id)
      if (!v) {
        const hot = s.kind === 'hot'
        const group = new Group()
        const room = this.terrain!.sample(s.x, s.y)
        const size = MathUtils.clamp(room / SPRITE_R, SPRITE_MIN, SPRITE_SCALE)
        const at = projectOut(this.terrain!, s.x, s.y, SPRITE_R * size)
        group.position.set(at.x, -at.y - (at.y === s.y ? SINK : 0), BEHIND)
        const crown = shade(hot ? geo.crown() : geo.iceCrown())
        const glow = this.own(glowMark())
        glow.material.uniforms.uColor.value.copy(hot ? HOT : COLD)
        glow.position.z = -0.6
        glow.scale.setScalar(3.6)
        group.add(shade(hot ? geo.sun() : geo.ice()), crown, glow)
        v = {
          group,
          crown,
          glow,
          kind: s.kind,
          born: t,
          gone: -1,
          size,
          turnX: new Glide(),
          turnY: new Glide(),
          held: new Glide(1),
        }
        this.sprites.set(s.id, v)
        this.level.add(group)
      }
    }
    for (const [id, v] of this.sprites) {
      if (v.gone < 0 && !sources.some((s) => s.id === id)) v.gone = t
      const age = t - v.born
      const out = v.gone < 0 ? 1 : 1 - smoother((t - v.gone) * 4.5)
      if (out < 1e-3) {
        v.glow.material.dispose()
        this.level.remove(v.group)
        this.sprites.delete(id)
        continue
      }
      const held = v.held.step(press?.kind === 'remove' && press.sourceId === id ? 0.86 : 1, dt, 30)
      const breathe = 1 + Math.sin(t * 2.4 + v.born) * 0.035
      v.group.scale.setScalar(Math.max(1e-3, spring(age) * out * v.size * breathe * held))
      const dx = this.planeAt.x - v.group.position.x
      const dy = this.planeAt.y - v.group.position.y
      const d = Math.hypot(dx, dy) + 6
      v.group.rotation.y = v.turnY.step((dx / d) * 0.6, dt, 8)
      v.group.rotation.x = v.turnX.step((-dy / d) * 0.45, dt, 8)
      v.crown.rotation.z += dt * (v.kind === 'hot' ? 0.7 : -0.4)
      v.glow.material.uniforms.uAlpha.value = 0.34 + 0.05 * Math.sin(t * 3 + v.born)
    }
  }

  private moveBalloon(at: { x: number; y: number; angle: number }, r: number, alive: boolean, i: number) {
    let m = this.balloons[i]
    if (!m) {
      m = shade(geo.balloon[i % BALLOON_COLORS.length]())
      this.balloons[i] = m
      this.level.add(m)
    }
    m.visible = alive
    m.scale.setScalar(r)
    m.position.set(at.x, -at.y, 0)
    m.rotation.z = at.angle
  }

  private cloudMesh(n: number): InstancedMesh {
    const m = new InstancedMesh(geo.cloud(), solid(), n)
    m.frustumCulled = false
    return m
  }

  private moveClouds(show: Playback, n: number) {
    if (!this.clouds || this.clouds.count !== n) {
      if (this.clouds) {
        this.level.remove(this.clouds)
        this.clouds.dispose()
      }
      this.clouds = this.cloudMesh(n)
      this.level.add(this.clouds)
    }
    const o = this.o
    o.rotation.set(0, 0, 0)
    const at = this.cloudAt
    for (let i = 0; i < n; i++) {
      show.cloud(i, at)
      // 靠近山体按净空收小，永不与坡地相交；整体退到装置与旗帜之后
      const room = this.terrain!.sample(at[0], at[1]) - 2.4
      const size = Math.min(at[2] * 0.62, Math.max(0, room * 0.8)) * ramp(at[3], 0, 0.7)
      o.position.set(at[0], -at[1], -9 - (i % 3) * 5)
      o.scale.setScalar(Math.max(1e-3, size))
      o.updateMatrix()
      this.clouds.setMatrixAt(i, o.matrix)
    }
    this.clouds.instanceMatrix.needsUpdate = true
    const far = this.farClouds
    if (!far) return
    const { w, h } = far.userData.world as { w: number; h: number }
    for (let i = 0; i < far.count; i++) {
      const [z0, z1] = FAR_BANDS[i % 2]
      const a = (i * 0.618) % 1
      const z = z0 + (z1 - z0) * a
      const span = w + 90 - z * 1.1
      const u = (((i * 0.381966) % 1) + (this.clock * (0.5 + a * 0.5)) / span) % 1
      // 两端渐隐渐显，绕回时看不出瞬移
      const edge = ramp(u, 0, 0.06) * (1 - ramp(u, 0.94, 1))
      o.position.set((u - 0.5) * span + w / 2, -h * (0.04 + 0.34 * ((i * 0.7548) % 1)) - z * 0.12, z)
      o.scale.setScalar(Math.max(1e-3, (3.6 + ((i * 0.27) % 1) * 4.2) * edge))
      o.updateMatrix()
      far.setMatrixAt(i, o.matrix)
    }
    far.instanceMatrix.needsUpdate = true
  }

  private moveMarks(press: PressVisual | null, hover: Vec2 | null, snap: FrameSnapshot) {
    const p = this.press
    p.visible = press !== null
    if (press) {
      const k = Math.min(1, (performance.now() - press.start) / LONG_PRESS_MS)
      const remove = press.kind === 'remove'
      p.position.set(press.x, -press.y, 1)
      p.scale.setScalar(remove ? 3 : 2.5)
      p.material.uniforms.uK.value = remove ? 1 : k
      p.material.uniforms.uColor.value.copy(
        remove
          ? TMP.set(0xffffff)
          : TMP.copy(press.source === 'cold' ? COLD : HOT).lerp(
              press.source === 'cold' ? HOT : COLD,
              MathUtils.smoothstep(k, 0.55, 1),
            ),
      )
    }
    const h = this.hover
    h.visible = hover !== null && press === null && snap.phase === 'playing'
    if (hover && h.visible) {
      h.position.set(hover.x, -hover.y, 1)
      h.scale.setScalar(1.7)
      h.material.uniforms.uColor.value.set(0xffffff)
      h.material.uniforms.uAlpha.value = 0.55
    }
  }
}

const TMP = new Color()

// 让局部 +z 指向风向，并朝镜头偏 out 分量：环与扇盘不会退化成一条线
function aim(m: Object3D, dir: number, out: number) {
  axis.set(Math.cos(dir), -Math.sin(dir), out).normalize()
  m.quaternion.setFromUnitVectors(Z, axis)
}
