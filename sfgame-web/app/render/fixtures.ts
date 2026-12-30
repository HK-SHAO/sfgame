// 关卡里固定的物件：旗帜、篝火与冰晶、风扇、光羽、风环、气球
import { Color, Group, Mesh, PlaneGeometry, type BufferGeometry, type Material } from 'three'
import { Glide, pulse, Slip } from '../core/motion.ts'
import { fanDirection } from '../game/rules.ts'
import type { Terrain } from '../sim/terrain.ts'
import { GOAL_LIFT } from '../sim/types.ts'
import type { FrameSnapshot, LevelView, SourceView } from '../worker/protocol.ts'
import { COLD, HOT, paintMaterial } from './air.ts'
import { aim, BALLOON_COLORS, BEHIND, geo, own, shade, SINK } from './kit.ts'
import { beamMark, glowMark, goalMark, type Mark } from './marks.ts'
import type { Playback } from './playback.ts'
import { isletGeometry, paint } from './shapes.ts'
import type { Theme } from './themes.ts'

const VISITED = new Color(0xffd257)
// 光羽略朝两侧摆动但永远以正面示人：转到侧面就只剩一条线
const FEATHER_SWING = 0.5

// 旗面：迎风展开、无风下垂，全部来自当地流体速度
let cloth: BufferGeometry | undefined
const clothGeometry = () => {
  if (cloth) return cloth
  const g = new PlaneGeometry(2.7, 1.7, 9, 3)
  g.translate(1.35, 0, 0)
  return (cloth = paint(g, 0xffffff, 0.35))
}
const clothMaterial = (color: Color) =>
  paintMaterial({
    facet: true,
    uniforms: { uFlag: { value: color } },
    vertexBody: /* glsl */ `
vec4 pole = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
vec3 blow = airAt(pole.xy);
float pull = blow.x / (abs(blow.x) + 0.7);
float open = clamp(abs(pull) * 1.35, 0.22, 1.0);
float side = pull / sqrt(pull * pull + 0.0004);
float k = transformed.x;
float wave = sin(k * 2.6 - uTime * 4.6 + transformed.y) * k * (0.07 + 0.09 * open);
wp4 = vec4(pole.x + side * k * open, pole.y + transformed.y - k * (1.0 - open) * 1.05 + wave * 0.5, pole.z + wave + 0.1, 1.0);`,
    fragmentHead: 'uniform vec3 uFlag;',
    fragmentColor: 'diffuseColor.rgb = uFlag;',
  })

interface Goal {
  pole: Group
  ring: Mark
  beam: Mark
  flag: Color
  done: Glide
  rise: Glide
}

export class Fixtures {
  readonly group = new Group()
  private terrain: Terrain | null = null
  private islets = new Map<Theme, BufferGeometry>()
  private islet!: BufferGeometry
  private goalColor = new Color()
  private goals: Goal[] = []
  private fans: { group: Group; blades: Mesh; def: LevelView['fans'][number]; dir: Slip }[] = []
  private flames: Mesh[] = []
  private shrines: Mesh[] = []
  private feathers: { mesh: Mesh; glow: Mark; y: number; left: Glide }[] = []
  private rings: { mesh: Mesh; glow: Mark; kicked: number }[] = []
  private balloons: { mesh: Mesh; x: Slip; y: Slip; left: Glide }[] = []
  private clock = 0

  build(view: LevelView, th: Theme, terrain: Terrain) {
    this.terrain = terrain
    this.islet = this.islets.get(th) ?? isletGeometry(th.rock[0], th.grass[1], th.grass[0])
    this.islets.set(th, this.islet)
    this.group.traverse((m) => {
      if (m instanceof Mesh && m.userData.owned === true) (m.material as Material).dispose()
    })
    this.group.clear()
    this.flames = []
    this.shrines = []
    this.goalColor.set(th.goal)
    this.goals = view.goals.map((g) => this.makeGoal(g))
    view.fixedSources.forEach((s) => this.makeStation(s))
    this.fans = view.fans.map((f) => this.makeFan(f))
    this.feathers = view.feathers.map((f) => this.makeFeather(f))
    this.rings = view.rings.map((r) => this.makeRing(r))
    this.balloons = []
  }

  kickRing(i: number) {
    if (this.rings[i]) this.rings[i].kicked = this.clock
  }

  update(dt: number, show: Playback, snap: FrameSnapshot) {
    this.clock += dt
    const t = this.clock
    this.goals.forEach((g, i) => {
      const done = g.done.step(snap.visited[i] ? 1 : 0, dt, 12)
      const open = snap.goalsRevealed ? 1 : 0
      if (Number.isNaN(g.rise.value)) g.rise.jump(open)
      const risen = g.rise.step(open, dt, 12)
      g.flag.copy(this.goalColor).lerp(VISITED, done)
      g.ring.material.uniforms.uAlpha.value = (1 - done * 0.75) * (0.3 + 0.7 * risen)
      g.ring.material.uniforms.uK.value = risen
      g.beam.material.uniforms.uAlpha.value = (1 - done) * risen
      g.pole.scale.y = 0.55 + 0.45 * risen
    })
    for (const f of this.fans) {
      aim(f.group, f.dir.step(fanDirection(f.def, show.time), dt, 0.2, 9), 0.6)
      f.blades.rotation.z -= dt * (5 + f.def.power * 0.35)
    }
    this.flames.forEach((m, i) => {
      const k = 1 + 0.13 * Math.sin(t * 11 + i) + 0.08 * Math.sin(t * 17.3 + i * 2)
      m.scale.set(2 - k, k * 1.05, 2 - k)
      m.rotation.y = Math.sin(t * 3 + i) * 0.4
    })
    this.shrines.forEach((m, i) => {
      m.rotation.y = t * 0.6
      m.position.y = 0.3 + Math.sin(t * 1.5 + i) * 0.18
    })
    this.feathers.forEach((f, i) => {
      const k = f.left.step(snap.feathers[i] ? 0 : 1, dt, snap.feathers[i] ? 16 : 10)
      f.mesh.visible = f.glow.visible = k > 2e-3
      f.mesh.scale.setScalar(Math.max(1e-3, 1.4 * k * (2 - k)))
      f.mesh.rotation.set(
        0.12,
        Math.sin(t * 1.4 + i * 2) * FEATHER_SWING + (1 - k) * 5,
        0.42 + Math.sin(t * 1.1 + i) * 0.14,
      )
      f.mesh.position.y = f.y + Math.sin(t * 1.8 + i * 1.7) * 0.25
      f.glow.scale.setScalar(2.9 + Math.sin(t * 2.6 + i) * 0.25)
      f.glow.material.uniforms.uAlpha.value = 0.3 * k
    })
    for (const r of this.rings) {
      const kick = pulse(t - r.kicked, 0.16)
      r.mesh.rotateZ(dt * (0.7 + kick * 9))
      r.mesh.scale.setScalar(1 + kick * 0.35)
      r.glow.scale.setScalar(4.4 + kick * 3)
      r.glow.material.uniforms.uAlpha.value = 0.28 + kick * 0.6
    }
    snap.balloons.forEach((b, i) => {
      const v = (this.balloons[i] ??= this.makeBalloon(i))
      const at = show.balloon(i)
      const k = v.left.step(b.alive ? 1 : 0, dt, b.alive ? 10 : 34)
      v.mesh.visible = k > 2e-3
      v.mesh.scale.setScalar(Math.max(1e-3, b.r * k))
      v.mesh.position.set(v.x.step(at.x, dt, 0.8, 8), -v.y.step(at.y, dt, 0.8, 8), 0)
      v.mesh.rotation.z = at.angle
    })
  }

  private makeGoal(g: LevelView['goals'][number]): Goal {
    const pole = new Group()
    pole.position.set(g.x, -g.anchorY, -1.9)
    const flag = new Color()
    const flagMesh = own(new Mesh(clothGeometry(), clothMaterial(flag)))
    flagMesh.position.set(0.12, 3.85, 0)
    flagMesh.frustumCulled = false
    pole.add(shade(geo.pole()), flagMesh)
    const ring = own(goalMark())
    ring.position.set(g.x, -(g.anchorY - GOAL_LIFT), 1.9)
    ring.scale.setScalar(g.r)
    ring.material.uniforms.uR.value = g.r
    ring.material.uniforms.uColor.value = this.goalColor
    const beam = own(beamMark())
    beam.position.set(g.x, -g.anchorY + 8, -1.2)
    beam.scale.set(g.r * 0.62, 9, 1)
    beam.material.uniforms.uColor.value = this.goalColor
    this.group.add(pole, ring, beam)
    return { pole, ring, beam, flag, done: new Glide(), rise: new Glide(Number.NaN) }
  }

  private makeStation(s: SourceView) {
    const g = new Group()
    g.position.set(s.x, -s.y - SINK, BEHIND)
    const hot = s.kind === 'hot'
    const glow = own(glowMark())
    glow.material.uniforms.uColor.value.copy(hot ? HOT : COLD)
    glow.material.uniforms.uAlpha.value = hot ? 0.55 : 0.36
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
      this.shrines.push(c)
      g.add(c)
    }
    this.group.add(g)
  }

  private makeFan(def: LevelView['fans'][number]) {
    const group = new Group()
    group.position.set(def.x, -def.y - SINK, BEHIND)
    const blades = shade(geo.blades())
    group.add(shade(geo.fan()), blades)
    this.group.add(this.support(def.x, def.y, 1.9), group)
    return { group, blades, def, dir: new Slip() }
  }

  private makeFeather(f: { x: number; y: number }) {
    const mesh = shade(geo.feather())
    mesh.position.set(f.x, -f.y, 0)
    const glow = own(glowMark())
    glow.position.set(f.x, -f.y, -0.3)
    glow.material.uniforms.uColor.value.set(0xffc94a)
    this.group.add(mesh, glow)
    return { mesh, glow, y: -f.y, left: new Glide(1) }
  }

  private makeRing(r: LevelView['rings'][number]) {
    const mesh = shade(geo.ring())
    mesh.position.set(r.x, -r.y, 0)
    aim(mesh, r.dir, 0.72)
    const glow = own(glowMark())
    glow.position.set(r.x, -r.y, -0.4)
    glow.material.uniforms.uColor.value.set(0x57e8ff)
    this.group.add(mesh, glow)
    return { mesh, glow, kicked: -9 }
  }

  private makeBalloon(i: number) {
    const mesh = shade(geo.balloon[i % BALLOON_COLORS.length]())
    this.group.add(mesh)
    return { mesh, x: new Slip(), y: new Slip(), left: new Glide(1) }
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
}
