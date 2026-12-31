// 舞台：全应用唯一 WebGL 上下文，换关只换场景内容。各部分在此按帧编排
import {
  DirectionalLight,
  HemisphereLight,
  InstancedMesh,
  MathUtils,
  Mesh,
  Points,
  NoToneMapping,
  PCFShadowMap,
  Raycaster,
  Scene,
  Vector2,
  WebGLRenderer,
} from 'three'
import type { GlassSheet } from '../core/glass.ts'
import { NO_INSETS } from '../core/viewport.ts'
import type { Quality } from '../core/governor.ts'
import { Glide, pulse, smoother } from '../core/motion.ts'
import { fnv1a } from '../core/seed.ts'
import type { ThemeId } from '../game/types.ts'
import { terrainFromField } from '../sim/terrain.ts'
import type { PressVisual, Vec2 } from '../sim/types.ts'
import type { FrameSnapshot, LevelView, SimCue } from '../worker/protocol.ts'
import { air, bindField } from './air.ts'
import { Backdrop } from './backdrop.ts'
import { Camera } from './camera.ts'
import { CloudField } from './clouds.ts'
import { Effects } from './effects.ts'
import { FieldFeed } from './field.ts'
import { Fixtures } from './fixtures.ts'
import { Landscape } from './landscape.ts'
import { Particles } from './particles.ts'
import { Plane } from './plane.ts'
import { Playback, type Pose } from './playback.ts'
import { Pointer } from './pointer.ts'
import { Post } from './post.ts'
import { FOV } from './rig.ts'
import { Sprites } from './sprites.ts'
import { THEME_DEFS, type Theme } from './themes.ts'
import { Wind } from './wind.ts'

export type StageMode = 'play' | 'attract'

const SEA_DROP = 3.4
const SCENE_FADE_S = 0.95
const QUALITY_FADE_S = 0.6
const LAND_MIN_SPEED = 0.6

export interface Pointing {
  press: PressVisual | null
  hover: Vec2 | null
  ghost: Pose | null
}

export class Stage {
  readonly stats = { draws: 0, triangles: 0 }
  private renderer: WebGLRenderer
  private scene = new Scene()
  private camera: Camera
  private backdrop = new Backdrop()
  private landscape = new Landscape()
  private wind = new Wind()
  private clouds = new CloudField()
  private fixtures = new Fixtures()
  private sprites = new Sprites()
  private plane = new Plane()
  private pointer = new Pointer()
  private particles = new Particles()
  private effects: Effects
  private field = new FieldFeed()
  private post = new Post()
  private key = new DirectionalLight()
  private fill = new HemisphereLight()
  private show = new Playback()
  private theme: Theme = THEME_DEFS.dawn
  private mode: StageMode = 'play'
  private view: LevelView | null = null
  private id = ''
  private world = { w: 76, h: 56 }
  private fade = { age: 1, span: 1 }
  private flashAt = -9
  private dark = new Glide()
  private clock = 0
  private calm: boolean
  private grassMax = 9000
  private ray = new Raycaster()

  constructor(canvas: HTMLCanvasElement, calm: boolean) {
    this.calm = calm
    this.camera = new Camera(calm)
    this.effects = new Effects(this.particles.bursts, calm)
    this.renderer = new WebGLRenderer({
      canvas,
      antialias: false,
      alpha: false,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
    })
    this.post.detect(this.renderer)
    this.renderer.toneMapping = NoToneMapping
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = PCFShadowMap
    this.renderer.info.autoReset = false
    const { shadow } = this.key
    this.key.castShadow = true
    shadow.mapSize.set(2048, 2048)
    shadow.bias = -0.0034
    shadow.normalBias = 0.16
    shadow.intensity = 0.72
    this.scene.add(this.key, this.key.target, this.fill)
    for (const part of [
      this.backdrop,
      this.landscape,
      this.wind,
      this.clouds,
      this.fixtures,
      this.sprites,
      this.plane,
      this.pointer,
      this.particles,
    ])
      this.scene.add(part.group)
  }

  get canvas(): HTMLCanvasElement {
    return this.renderer.domElement
  }

  // 在旧上下文失效时解绑 Three 的释放回调，避免恢复后的 resize 删除旧句柄。
  releaseGpu() {
    this.post.dispose()
    this.key.shadow.dispose()
    this.key.shadow.map = null
    this.wind.releaseTextures()
    air.uField.value.dispose()
    air.uSolid.value.dispose()
    this.scene.traverse((part) => {
      if (!(part instanceof Mesh || part instanceof Points)) return
      if (part instanceof InstancedMesh) part.dispose()
      part.geometry.dispose()
      if (Array.isArray(part.material)) {
        for (const material of part.material) material.dispose()
      } else part.material.dispose()
    })
  }

  restored() {
    this.fade.age = this.fade.span
    this.post.wipe = 1
    this.renderer.info.autoReset = false
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = PCFShadowMap
  }

  setQuality(q: Quality) {
    if (this.view) this.dissolve(QUALITY_FADE_S, true)
    this.post.configure(q.samples, q.bloom)
    this.grassMax = q.grass
    const { shadow } = this.key
    this.key.castShadow = q.shadow > 0
    if (q.shadow > 0 && shadow.mapSize.x !== q.shadow) {
      shadow.mapSize.set(q.shadow, q.shadow)
      shadow.map?.dispose()
      shadow.map = null
    }
  }

  resize(w: number, h: number, dpr: number, safe = NO_INSETS) {
    if (this.renderer.info.render.frame > 0 && this.fade.age >= this.fade.span) this.dissolve(0.24, true)
    this.renderer.setPixelRatio(dpr)
    this.renderer.setSize(w, h, false)
    this.post.resize(w, h, dpr)
    this.particles.uPixel.value = (h * dpr) / (2 * Math.tan(MathUtils.degToRad(FOV / 2)))
    this.camera.resize(w, h, this.world, safe)
  }

  // 主页实景与正式开局是同一关时不重建场景，镜头从眼前画面直接飞入
  load(view: LevelView, id: string, theme: ThemeId, mode: StageMode) {
    this.mode = mode
    const same =
      id === this.id && this.theme === THEME_DEFS[theme] && JSON.stringify(view) === JSON.stringify(this.view)
    if (this.view && !same) this.dissolve(SCENE_FADE_S, this.calm)
    const resumed = this.view !== null && same
    this.view = view
    this.show.clear()
    if (resumed) {
      this.restarted()
      return
    }
    this.id = id
    this.world = view.world
    this.theme = THEME_DEFS[theme]
    this.build(view, this.theme, fnv1a(id))
    this.camera.arrive(view.world, mode === 'attract')
  }

  private build(view: LevelView, th: Theme, seed: number) {
    const { world } = view
    const { nx, ny, cell, origin, field } = view.terrain
    air.uSea.value = -(world.h + SEA_DROP)
    bindField(nx, ny, cell, origin, field)
    this.field.reset(new Uint8Array(nx * ny * 4).fill(128))
    const terrain = terrainFromField(field, { nx, ny, origin }, cell)
    const goals = view.goals.map((g) => ({ x: g.x, r: g.r }))
    this.backdrop.setTheme(th)
    this.backdrop.build(th, world, seed % 997)
    this.landscape.build(terrain, world, th, seed, goals, this.grassMax)
    this.wind.build(world, th.wind, 0xfff3d6)
    this.clouds.build(terrain, world)
    this.fixtures.build(view, th, terrain)
    this.sprites.build(terrain)
    this.plane.build(terrain, th.wind)
    this.particles.setTheme(th, world)
    this.light(th, world)
  }

  private light(th: Theme, { w, h }: { w: number; h: number }) {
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
  }

  private dissolve(span: number, plain: boolean) {
    this.post.freeze(plain)
    this.fade = { age: 0, span }
  }

  private restarted() {
    this.wind.releaseTrail()
    this.plane.respawn()
    this.field.cut()
  }

  // 返回被换下的缓冲，供调用方归还 worker 复用
  setFrame(snap: FrameSnapshot, steps: number, field: Uint8Array, tracers: Uint16Array): ArrayBufferLike[] {
    const { x, y } = this.show.plane
    if (this.show.push(snap, steps)) {
      this.restarted()
      this.effects.vanished(x, y)
    }
    return [this.field.push(field).buffer, this.wind.setTracers(tracers).buffer]
  }

  setInset(bottom: number) {
    this.camera.setInset(bottom)
  }

  setLook(nx: number, ny: number) {
    this.camera.setLook(nx, ny)
  }

  setGlass(sheet: GlassSheet, veil: number) {
    const x = this.camera.look.x.value
    const y = 1.2 - this.camera.look.y.value
    const aim = Math.hypot(x, y)
    this.post.dim = sheet.dim
    this.post.glass.set(sheet, this.dark.value, x / aim, -y / aim, veil)
  }

  draw(dt: number, rate: number, { press, hover, ghost }: Pointing) {
    this.clock += dt
    this.dark.step(this.theme.dark ? 1 : 0, dt, 15)
    air.uTime.value = this.clock % 16384
    const snap = this.show.latest
    if (snap) {
      this.show.step(dt, rate)
      this.wind.setTrail(snap.planeTrail, this.show.time, this.show.plane)
      this.plane.update(dt, this.show.plane)
      this.fixtures.update(dt, this.show, snap)
      this.sprites.update(dt, snap.sources, press, this.plane.at)
      this.clouds.update(dt, this.show, snap.clouds.length / 4)
    }
    this.plane.setGhost(ghost, dt)
    this.pointer.update(dt, press, hover)
    this.field.step(dt)
    this.wind.step(dt)
    this.particles.step(dt)
    this.camera.step(dt, { home: this.mode === 'attract', close: snap?.phase === 'won', subject: this.plane.at })
    if (this.fade.age < this.fade.span) {
      this.fade.age += dt
      this.post.wipe = smoother(this.fade.age / this.fade.span)
    }
    const { cam, look } = this.camera
    this.backdrop.frame(cam.aspect, look.x.value * 0.012, look.y.value * 0.008)
    this.renderer.info.reset()
    const flash = 0.22 * pulse(this.clock - this.flashAt, 0.18)
    this.post.render(this.renderer, this.scene, cam, this.theme.bloom, this.calm ? 0 : 1, flash)
    this.stats.draws = this.renderer.info.render.calls
    this.stats.triangles = this.renderer.info.render.triangles
  }

  toWorld(clientX: number, clientY: number): Vec2 | null {
    const r = this.canvas.getBoundingClientRect()
    if (!r.width || !r.height) return null
    const p = new Vector2(((clientX - r.left) / r.width) * 2 - 1, 1 - ((clientY - r.top) / r.height) * 2)
    this.ray.setFromCamera(p, this.camera.cam)
    const { origin, direction } = this.ray.ray
    if (Math.abs(direction.z) < 1e-6) return null
    const k = -origin.z / direction.z
    const x = origin.x + direction.x * k
    const y = -(origin.y + direction.y * k)
    return x < 0 || x > this.world.w || y < 0 || y > this.world.h ? null : { x, y }
  }

  placed(x: number, y: number, hot: boolean) {
    this.effects.placed(x, y, hot)
  }

  removed(x: number, y: number) {
    this.effects.removed(x, y)
  }

  cue(c: SimCue) {
    const view = this.view!
    switch (c.k) {
      case 'goal': {
        const g = view.goals[c.i]
        this.effects.goal(g.x, g.anchorY - 2, c.won, this.theme.goal)
        if (c.won) this.flashAt = this.clock
        break
      }
      case 'feather':
        this.effects.feather(view.feathers[c.i].x, view.feathers[c.i].y)
        break
      case 'ring': {
        const r = view.rings[c.i]
        this.fixtures.kickRing(c.i)
        this.effects.ring(r.x, r.y, r.dir)
        break
      }
      case 'pop': {
        const b = this.show.latest?.balloons[c.i]
        if (b) this.effects.popped(b.x, b.y, b.r, c.i)
        break
      }
      case 'land':
        if (c.speed > LAND_MIN_SPEED)
          this.effects.landed(this.plane.at.x, -this.plane.at.y, c.speed, this.theme.sea[1] as number)
        break
    }
  }

  dispose() {
    this.releaseGpu()
    this.renderer.dispose()
  }
}
