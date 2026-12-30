// 舞台：全应用唯一 WebGL 上下文，换关只换场景内容。相机、画质档与一次性特效在此编排
import {
  Color,
  DirectionalLight,
  HemisphereLight,
  MathUtils,
  NoToneMapping,
  PCFShadowMap,
  PerspectiveCamera,
  Raycaster,
  Scene,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three'
import type { ThemeId } from '../game/types.ts'
import type { FrameSnapshot, LevelView } from '../sim/worker-protocol.ts'
import type { PressVisual, Vec2 } from '../sim/types.ts'
import { terrainFromField } from '../sim/terrain.ts'
import { fnv1a } from '../game/seed.ts'
import type { Quality } from '../core/governor.ts'
import type { GlassSheet } from '../core/glass.ts'
import { Glide, pulse, smoother } from '../core/motion.ts'
import { air, bindField } from './air.ts'
import { Actors, BALLOON_COLORS } from './actors.ts'
import { Backdrop } from './backdrop.ts'
import { SHAPE, type Spray } from './bursts.ts'
import { Landscape } from './landscape.ts'
import { Particles } from './particles.ts'
import { Playback } from './playback.ts'
import { Post } from './post.ts'
import { FOV, frameWorld, PITCH, placeCamera, type Framing } from './rig.ts'
import { THEME_DEFS, type Theme } from './themes.ts'
import { Wind } from './wind.ts'

export type StageMode = 'play' | 'attract'

const SEA_DROP = 3.4
const WIPE_S = 0.95

const rgb = (hex: number): [number, number, number] => {
  const c = new Color(hex)
  return [c.r, c.g, c.b]
}
const GOLD = [rgb(0xffd257), rgb(0xfff2c0), rgb(0xffa93a)]
const CYAN = [rgb(0x6ff5ff), rgb(0xffffff)]
const PARTY = BALLOON_COLORS.map(rgb)

export class Stage {
  readonly stats = { draws: 0, triangles: 0 }
  private renderer: WebGLRenderer
  private scene = new Scene()
  private cam = new PerspectiveCamera(FOV, 1, 8, 760)
  private backdrop = new Backdrop()
  private landscape = new Landscape()
  private wind = new Wind()
  private actors = new Actors()
  private particles = new Particles()
  private post = new Post()
  private key = new DirectionalLight()
  private fill = new HemisphereLight()
  private world = { w: 76, h: 56 }
  private theme: Theme = THEME_DEFS.dawn
  private framing: Framing = { target: new Vector3(38, -28, 0), distance: 150 }
  private mode: StageMode = 'play'
  private show = new Playback()
  private view: LevelView | null = null
  private id = ''
  private wiped = WIPE_S
  private aim = { x: new Glide(), y: new Glide(), distance: new Glide(150), pitch: new Glide(PITCH), yaw: new Glide() }
  private fresh = true
  private won = false
  private flashAt = -9
  private flashPower = 0
  private jolts: { at: number; k: number }[] = []
  private dark = new Glide()
  private clock = 0
  private look = { x: new Glide(), y: new Glide() }
  private inset = new Glide()
  private insetTo = 0
  private sway = new Glide(1)
  private size = new Vector2(1, 1)
  private lookTo = new Vector2()
  private calm: boolean
  private grassMax = 9000
  private ray = new Raycaster()
  private tmp = new Vector3()

  constructor(canvas: HTMLCanvasElement, calm: boolean) {
    this.calm = calm
    this.renderer = new WebGLRenderer({
      canvas,
      antialias: false,
      alpha: false,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
    })
    this.renderer.toneMapping = NoToneMapping
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = PCFShadowMap
    this.renderer.info.autoReset = false
    this.key.castShadow = true
    this.key.shadow.mapSize.set(2048, 2048)
    this.key.shadow.bias = -0.0034
    this.key.shadow.normalBias = 0.16
    this.key.shadow.intensity = 0.72
    this.scene.add(
      this.backdrop.group,
      this.landscape.group,
      this.wind.group,
      this.actors.group,
      this.particles.group,
      this.key,
      this.key.target,
      this.fill,
    )
  }

  get canvas(): HTMLCanvasElement {
    return this.renderer.domElement
  }

  setQuality(q: Quality) {
    this.post.configure(q.samples, q.bloom)
    this.grassMax = q.grass
    if (this.key.castShadow !== q.shadow > 0) this.key.castShadow = q.shadow > 0
    if (q.shadow > 0 && this.key.shadow.mapSize.x !== q.shadow) {
      this.key.shadow.mapSize.set(q.shadow, q.shadow)
      this.key.shadow.map?.dispose()
      this.key.shadow.map = null
    }
  }

  resize(w: number, h: number, dpr: number) {
    this.renderer.setPixelRatio(dpr)
    this.renderer.setSize(w, h, false)
    this.post.resize(w, h, dpr)
    this.size.set(w, h)
    this.cam.aspect = w / h
    this.particles.uPixel.value = (h * dpr) / (2 * Math.tan(MathUtils.degToRad(FOV / 2)))
    this.reframe()
  }

  // 主页实景与正式开局是同一关时不重建场景，镜头从眼前画面直接飞入
  load(view: LevelView, id: string, theme: ThemeId, mode: StageMode) {
    this.mode = mode
    this.won = false
    this.show.clear()
    if (id === this.id && JSON.stringify(view) === JSON.stringify(this.view)) {
      this.view = view
      this.actors.respawn()
      this.wind.releaseTrail()
      return
    }
    if (this.view) {
      this.post.freeze()
      this.wiped = this.calm ? WIPE_S / 2 : 0
    }
    this.view = view
    this.id = id
    this.fresh = true
    this.world = view.world
    this.theme = THEME_DEFS[theme]
    const th = this.theme
    const { w, h } = view.world
    const seed = fnv1a(id)
    air.uSea.value = -(h + SEA_DROP)
    const { nx, ny, cell, origin, field } = view.terrain
    bindField(nx, ny, cell, origin, field)
    const terrain = terrainFromField(field, { nx, ny, origin }, cell)
    this.backdrop.setTheme(th)
    this.backdrop.build(th, view.world, seed % 997)
    this.landscape.build(
      terrain,
      view.world,
      th,
      seed,
      view.goals.map((g) => ({ x: g.x, r: g.r })),
      this.grassMax,
    )
    this.wind.build(view.world, th.wind, 0xfff3d6)
    this.actors.build(view, th, terrain)
    this.particles.setTheme(th, view.world)

    this.key.color.set(th.light)
    this.key.intensity = th.lightPower
    this.fill.color.set(th.hemi[0])
    this.fill.groundColor.set(th.hemi[1])
    this.fill.intensity = th.hemi[2]
    this.key.target.position.set(w / 2, -h / 2, -6)
    this.key.position
      .set(...th.lightDir)
      .normalize()
      .multiplyScalar(140)
      .add(this.key.target.position)
    const c = this.key.shadow.camera
    const half = Math.max(w, h) * 0.5 + 26
    c.left = c.bottom = -half
    c.right = c.top = half
    c.near = 50
    c.far = 240
    c.updateProjectionMatrix()

    this.reframe()
  }

  // 返回被换下的缓冲，供调用方归还 worker 复用
  setFrame(snap: FrameSnapshot, steps: number, field: Uint8Array, tracers: Float32Array): ArrayBufferLike[] {
    const tex = air.uField.value
    const oldField = tex.image.data as Uint8Array
    tex.image.data = field as never
    tex.needsUpdate = true
    const oldLines = this.wind.setTracers(tracers)
    const { x, y } = this.show.plane
    if (this.show.push(snap, steps)) {
      this.wind.releaseTrail()
      this.actors.respawn()
      this.spray({
        x,
        y: -y,
        n: 14,
        shape: SHAPE.dot,
        colors: [[1, 1, 1]],
        speed: [2, 8],
        size: [0.5, 1.2],
        life: [0.3, 0.7],
        drag: 4,
      })
    }
    this.won = snap.phase === 'won'
    return [oldField.buffer, oldLines.buffer]
  }

  // 主页面板占去下缘：平移视窗使玩法区落在剩余空间中央（占比 0..1）
  setInset(bottom: number) {
    this.insetTo = bottom
  }

  setLook(nx: number, ny: number) {
    this.lookTo.set(nx, ny)
  }

  setGhost(at: { x: number; y: number; angle: number } | null) {
    this.actors.setGhost(at)
  }

  setGlass(sheet: GlassSheet, veil: number) {
    const x = this.look.x.value
    const y = 1.2 - this.look.y.value
    const aim = Math.hypot(x, y)
    this.post.dim = sheet.dim
    this.post.glass.set(sheet, this.dark.value, x / aim, -y / aim, veil)
  }

  draw(dt: number, rate: number, press: PressVisual | null, hover: Vec2 | null) {
    this.clock += dt
    this.dark.step(this.theme.dark ? 1 : 0, dt, 15)
    air.uTime.value = this.clock % 4096
    const snap = this.show.latest
    if (snap) {
      this.show.step(dt, rate)
      this.wind.setTrail(snap.planeTrail, this.show.time, this.show.plane)
      this.actors.update(dt, this.show, snap, press, hover)
    }
    this.wind.step(dt)
    this.particles.step(dt)
    this.moveCamera(dt)
    if (this.wiped < WIPE_S) {
      this.wiped += dt
      this.post.wipe = smoother(this.wiped / WIPE_S)
    }
    this.backdrop.frame(this.cam.aspect, this.look.x.value * 0.012, this.look.y.value * 0.008)
    this.renderer.info.reset()
    this.post.render(
      this.renderer,
      this.scene,
      this.cam,
      this.theme.bloom,
      this.calm ? 0 : 1,
      this.flashPower * pulse(this.clock - this.flashAt, 0.12),
    )
    this.stats.draws = this.renderer.info.render.calls
    this.stats.triangles = this.renderer.info.render.triangles
  }

  toWorld(clientX: number, clientY: number): Vec2 | null {
    const r = this.canvas.getBoundingClientRect()
    if (r.width === 0) return null
    const p = new Vector2(((clientX - r.left) / r.width) * 2 - 1, 1 - ((clientY - r.top) / r.height) * 2)
    this.ray.setFromCamera(p, this.cam)
    const { origin, direction } = this.ray.ray
    if (Math.abs(direction.z) < 1e-6) return null
    const k = -origin.z / direction.z
    const x = origin.x + direction.x * k
    const y = -(origin.y + direction.y * k)
    return x < 0 || x > this.world.w || y < 0 || y > this.world.h ? null : { x, y }
  }

  placed(x: number, y: number, hot: boolean) {
    const colors = hot ? [rgb(0xff6a2e), rgb(0xffc04d)] : [rgb(0x5fb4ff), rgb(0xe2f5ff)]
    this.spray({
      x,
      y: -y,
      n: 18,
      shape: SHAPE.dot,
      colors,
      speed: [5, 13],
      size: [0.4, 0.9],
      life: [0.3, 0.6],
      drag: 4,
    })
    this.shock(x, y, colors[0], 7)
  }

  removed(x: number, y: number) {
    this.spray({
      x,
      y: -y,
      n: 12,
      shape: SHAPE.dot,
      colors: [[1, 1, 1]],
      speed: [2, 7],
      size: [0.5, 1.1],
      life: [0.25, 0.5],
      drag: 5,
    })
  }

  popped(i: number) {
    const b = this.show.latest?.balloons[i]
    if (!b) return
    const c = PARTY[i % PARTY.length]
    this.spray({
      x: b.x,
      y: -b.y,
      n: 26,
      shape: SHAPE.chip,
      colors: [c, [1, 1, 1]],
      speed: [6, 17],
      size: [0.5, 1],
      life: [0.7, 1.5],
      gravity: 9,
      drag: 1.6,
    })
    this.shock(b.x, b.y, c, b.r * 5)
    this.jolt(0.35)
  }

  feather(x: number, y: number) {
    this.spray({
      x,
      y: -y,
      n: 22,
      shape: SHAPE.dot,
      colors: GOLD,
      speed: [3, 12],
      size: [0.35, 0.85],
      life: [0.4, 1],
      gravity: -2,
      drag: 3,
    })
    this.shock(x, y, GOLD[0], 8)
  }

  ring(i: number, x: number, y: number, dir: number) {
    this.actors.kickRing(i)
    this.spray({
      x,
      y: -y,
      n: 26,
      shape: SHAPE.dot,
      colors: CYAN,
      speed: [10, 30],
      size: [0.3, 0.8],
      life: [0.25, 0.7],
      drag: 2,
      dir: -dir,
      cone: 0.35,
    })
    this.shock(x, y, CYAN[0], 12)
    this.jolt(0.3)
  }

  landed(speed: number) {
    const p = this.actors.planeAt
    this.spray({
      x: p.x,
      y: p.y - 0.4,
      n: Math.min(14, 4 + Math.round(speed * 3)),
      shape: SHAPE.dot,
      colors: [rgb(this.theme.sea[1])],
      speed: [1, 4],
      size: [0.6, 1.4],
      life: [0.3, 0.7],
      drag: 3,
      dir: Math.PI / 2,
      cone: 1.4,
    })
  }

  goal(x: number, y: number, won: boolean) {
    for (const side of won ? [-1, 0, 1] : [0]) {
      this.spray({
        x: x + side * 3,
        y: -y,
        n: won ? 60 : 34,
        shape: SHAPE.chip,
        colors: PARTY,
        speed: [10, won ? 30 : 20],
        size: [0.5, 1.1],
        life: [1.2, 2.6],
        gravity: 11,
        drag: 1.3,
        dir: Math.PI / 2 - side * 0.35,
        cone: 0.75,
      })
    }
    this.shock(x, y, rgb(this.theme.goal), won ? 26 : 16)
    if (won) {
      this.flashAt = this.clock
      this.flashPower = 0.3
    }
    this.jolt(won ? 0.5 : 0.25)
  }

  private spray(s: Spray) {
    this.particles.bursts.spawn(this.calm ? { ...s, n: Math.ceil(s.n / 3) } : s)
  }

  private shock(x: number, y: number, color: [number, number, number], size: number) {
    this.spray({
      x,
      y: -y,
      z: 0.6,
      n: 1,
      shape: SHAPE.ring,
      colors: [color],
      speed: [0, 0],
      size: [size, size],
      life: [0.55, 0.55],
    })
  }

  private jolt(k: number) {
    if (!this.calm) this.jolts.push({ at: this.clock, k })
  }

  private reframe() {
    // 取景按无偏移投影求解，否则偏移会被求解器抵消
    this.cam.clearViewOffset()
    const f = (this.framing = frameWorld(this.cam, this.world))
    if (!this.fresh && this.view) return
    this.inset.jump(this.insetTo)
    const start = this.mode === 'attract' || this.calm ? 0 : 1
    this.aim.x.jump(f.target.x)
    this.aim.y.jump(f.target.y)
    this.aim.distance.jump(f.distance * (1 + 0.16 * start))
    this.aim.pitch.jump(PITCH + 0.07 * start)
    this.aim.yaw.jump(-0.16 * start)
  }

  private moveCamera(dt: number) {
    const t = this.clock
    const f = this.framing
    const lx = this.look.x.step(this.lookTo.x, dt, 6)
    const ly = this.look.y.step(this.lookTo.y, dt, 6)
    const home = this.mode === 'attract'
    const live = this.calm ? 0 : 1
    const close = this.won && live && !home ? 1 : 0
    const p = this.actors.planeAt
    const omega = this.fresh || home ? 3.4 : 4.6
    const a = this.aim
    a.x.step(f.target.x + (p.x - f.target.x) * 0.42 * close, dt, omega)
    a.y.step(f.target.y + (p.y - f.target.y) * 0.42 * close, dt, omega)
    a.distance.step(f.distance * (home ? 0.9 : 1 - 0.22 * close), dt, omega)
    a.pitch.step(PITCH + (home ? 0.02 : 0), dt, omega)
    a.yaw.step(0, dt, omega)
    const sway = home ? 1 : 0.05 + 0.3 * close
    const yaw = a.yaw.value + live * (lx * 0.022 + Math.sin(t * 0.13) * 0.13 * this.sway.step(sway, dt, 2.4))
    const pitch = a.pitch.value + live * (Math.sin(t * 0.083) * 0.03 * this.sway.value - ly * 0.014)
    this.tmp.set(a.x.value, a.y.value, 0)
    this.jolts = this.jolts.filter((j) => t - j.at < 0.8)
    for (const j of this.jolts) {
      const k = j.k * pulse(t - j.at, 0.09)
      this.tmp.x += Math.sin(t * 47) * k
      this.tmp.y += Math.cos(t * 41) * k
    }
    const { x: w, y: h } = this.size
    const inset = this.inset.step(this.insetTo, dt, 4.6)
    if (Math.abs(inset) < 1e-4) this.cam.clearViewOffset()
    else this.cam.setViewOffset(w, h, 0, (h * inset) / 2, w, h)
    placeCamera(this.cam, this.tmp, a.distance.value, pitch, yaw)
    if (this.show.latest) this.fresh = false
  }

  dispose() {
    this.post.dispose()
    this.renderer.dispose()
  }
}
