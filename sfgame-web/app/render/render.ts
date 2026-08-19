import { MeshBatch, VERTEX_STRIDE } from './batch.ts'
import { GlRenderer, TRACER_RIBBON_SECTIONS, TRAIL_RIBBON_SECTIONS } from './gl.ts'
import {
  INSTANCE_FLOATS, POINT_BYTES, TRACER_ROW_BYTES, TRACER_TEX_ROWS, TRAIL_ROW_BYTES, TRAIL_RIBBON_MAX_POINTS,
  packPoint,
} from './ribbons.ts'
import type { EngineHandle } from '../wasm/engine.ts'
import { CLOUD_COUNT } from '../sim/clouds.ts'
import { fillCloudVerts } from './cloud-batch.ts'
import { fadeRetention, TRAIL_FADE_T, PLANE_TRAIL_FADE } from '../sim/trail.ts'
import { PLANE_LOCAL } from '../sim/bodies.ts'
import type { Vec2 } from '../sim/types.ts'
import { fanDirection } from '../game/simulation.ts'
import { gridAnchor, type Terrain } from '../sim/terrain.ts'
import { worldToGrid } from '../sim/grid.ts'
import { GOAL_LIFT, LONG_PRESS_MS, type PressVisual } from '../sim/types.ts'
import type { FanDef } from '../game/types.ts'
import { bilinearSample } from '../sim/fluid.ts'
import { TRAIL_LEN } from '../sim/particles.ts'
import {
  POLE_HEIGHT, FLAG_SAMPLE_DX, FLAG_SAMPLE_DY,
  TRACER_TAIL_SEGS, TRACER_FADE_IN, TRACER_FADE_OUT, TRACER_COUNT, VISIBLE_ALPHA,
  AIR_AMBIENT, AIR_SOFT, HOT, COLD,
  HEAD_ALPHA_AMBIENT, HEAD_ALPHA_STRONG, LINE_ALPHA_AMBIENT, LINE_ALPHA_COLORED,
  GUST_BASE, GUST_BOOST, GUST_FULL_SPEED,
  type SimViews, type CloudsView, type PlaneTrailView, type GoalView, type SourceView, type BalloonView,
} from '../sim/worker-protocol.ts'
import { Bursts } from './bursts.ts'

// 渲染消费的静态场景 + 每帧快照动态字段：来源单一（worker 帧快照），views 为场/示踪逐帧拷贝
export interface RenderView {
  world: { w: number; h: number }
  terrain: Terrain
  time: number
  plane: { x: number; y: number; angle: number }
  sources: SourceView[]
  visited: boolean[]
  goals: GoalView[]
  fixedSources: SourceView[]
  fans: FanDef[]
  balloons: BalloonView[]
  goalsRevealed: boolean
  views: SimViews | null
  ambient: { x: number; y: number; t: number }
  clouds: CloudsView
  planeTrail: PlaneTrailView
}

export interface SceneState {
  view: RenderView
  press: PressVisual | null
  now: number
}

type RGB = readonly [number, number, number]

// 轨迹尾段渐变：靠近起点的采样点线性减淡（头实尾虚）
const tailFade = (k: number, segs: number) => (k < segs ? k / segs : 1)

// 颜色插值（示踪/旗面共用）：模块级无闭包，每帧零开销
const mix = (a: number, b: number, t: number) => a + (b - a) * t

// 飞机轮廓遍历序（每帧复用，避免数组分配）
const PLANE_OUTLINE = [0, 1, 2, 3, 0] as const

const rgb = (r: number, g: number, b: number): RGB => [r / 255, g / 255, b / 255]

const FLAME_OUTER = rgb(255, 138, 62)
const FLAME_INNER = rgb(255, 215, 130)
const TRAIL_INK = rgb(64, 74, 106)
const INK_DARK = rgb(61, 52, 39)
const GOAL = rgb(47, 191, 113)
const SKY_TOP = rgb(255, 248, 234)
const SKY_BOTTOM = rgb(248, 226, 187)
const GROUND_FILL = rgb(236, 220, 186)
// 地表色 = 迁移前描边色：锐利轮廓沿 d=0 等值线，入地按 SDF 深度指数渐近混向原填充色（深度渐变唯一配色）
const GROUND_EDGE = rgb(216, 193, 147)
// 深度渐变特征长度（世界单位）：k = 1−exp(−深度/L)，表面过渡最陡、深处趋缓，视觉柔和自然
const GROUND_DEPTH_LEN = 8
const SUN = rgb(255, 196, 83)
const PAPER = rgb(255, 253, 248)
const FLAG_POLE = rgb(107, 91, 69)

const SUN_POS = [12, 9.5] as const
const SUN_RADIUS = 4
const SUN_BREATH_AMP = 0.12
const SUN_BREATH_PERIOD = 700

// 气球暖色系色板（按序循环，同关确定性）：冷调点缀一支呼应冷源色族
const BALLOON_COLORS: readonly RGB[] = [
  rgb(244, 106, 88),
  rgb(247, 178, 62),
  rgb(104, 196, 158),
  rgb(96, 164, 234),
]
export const balloonColor = (i: number): RGB => BALLOON_COLORS[i % BALLOON_COLORS.length]
// 系留细节（物理驱动无假动画）：锚点−球心混入重力下垂定倾角（摆动时朝锚点微倾、静息竖直），
// 绳刚性系在球底沿身轴伸出，与球同摆零相对位移
const BALLOON_STRING_DROP = 0.4 // 倾角方向的重力下垂混入量（半径分数）
const BALLOON_STRING_LEN = 0.8 // 绳长（半径分数）
const BALLOON_STRING_WIDTH = 0.16 // 绳线宽（世界单位）
const BALLOON_STRING_ALPHA = 0.42 // 绳实色透明度（无渐变）
const BALLOON_TILT_K = 0.6 // 倾角 = 绳偏角×系数
const BALLOON_TILT_MAX = 0.3 // 倾角上限（弧度）
// gate 未揭示时的幽灵提示透明度与揭示弹入时长（sim 钟，暂停同步冻结）
const GHOST_ALPHA = 0.13
const GOAL_REVEAL_S = 0.4

const TRACER_LINE_WIDTH = 0.3
const TRACER_HEAD_RADIUS = 0.3
const PLANE_TRAIL_TAIL_SEGS = 8
const PLANE_TRAIL_WIDTH = 0.36
// ribbon 宽度锥化（尾端收窄比例）：示踪短轨迹明显锥化更轻盈，飞机拖尾墨线微锥保稳重
const TRACER_RIBBON_TAPER = 0.55
const PLANE_TRAIL_RIBBON_TAPER = 0.3
// 折线单次调用点数上限 = 内核暂存区 pts_cap/2（moon/batch.mbt）；超限回落原折线不越界
const POLYLINE_PTS_MAX = 1024
const SOURCE_POP_RATE = 9
const SOURCE_GLOW_RADIUS = 4.8
const SOURCE_CORE_RADIUS = 1.15
const FAN_HOUSING_RADIUS = 1.5
const FAN_FACE_RADIUS = 1.05
const FAN_BLADE_LEN = 0.95
const FAN_BLADE_WIDTH = 0.3
const FAN_SPIN_RATE = 8
// 叶盘 3D 圆投影的短轴/长轴比（长轴 ⊥ dir）：玩家视角 ≈ 进气侧，圆盘投影为椭圆
const FAN_ELLIPSE_K = 0.5
// 场景揭示：换关首帧起内容层（地形/云/粒子/旗/源/飞机）整体淡入，天空恒定不参与（boot 帧已烘焙）
const REVEAL_MS = 160
const FLAG_RESPONSE_BASE = 1.2
const FLAG_RESPONSE_WIND = 3
// 旗面方向满幅风速：u 以下方向向量线性衰减到 0（连续过零），
// 取代单位方向+硬阈值——阈值处宽约 1 跳变到 0，风向反转时旗面会「啪」地消失再弹出
const FLAG_DIR_FULL = 0.3
const POLE_W = 0.34
const POLE_FABRIC_LEN = 1.8
const SLEEVE_W = 0.4
// 套筒长 = 旗面长 + 杆半径：顶/底帽尖对称超出旗面上下边各 POLE_W/2（底帽尖半径另占去 sr）
const SLEEVE_LEN = POLE_FABRIC_LEN + POLE_W / 2 - SLEEVE_W / 2

export class Renderer {
  readonly canvas: HTMLCanvasElement
  private gl: GlRenderer | null
  private batch: MeshBatch
  private cssW = 0
  private cssH = 0
  private scale = 1
  private ox = 0
  private oy = 0
  // 地形 SDF 场：关卡变化时上传内核一次（marching squares 每帧切等值线），每帧只按视域发范围
  private terrainKey: Terrain | null = null
  // 地形烘焙输出：视域（格索引数值四分量）变化才重烘——数值比较免模板串分配（D4 热路径零分配）
  private ti0 = NaN
  private tj0 = NaN
  private ti1 = NaN
  private tj1 = NaN
  private terrainCount = 0
  private bgDirty = true
  private revealMs: number
  private revealStart = -Infinity
  // 云顶点批（pos2+uv2+alpha+seed × 6 顶点/云）：形状全在片元，宿主只发四边形；容量随 CLOUD_COUNT 单源
  private cloudBuf = new Float32Array(CLOUD_COUNT * 6 * 6)
  // ribbon scratch：点纹理打包缓冲 + 实例属性（生命周期内恒定，每帧零分配）
  private tracerTexData = new Uint8Array(TRACER_ROW_BYTES * TRACER_TEX_ROWS)
  private tracerInst = new Float32Array(TRACER_COUNT * INSTANCE_FLOATS)
  private trailTexData = new Uint8Array(TRAIL_ROW_BYTES)
  private trailInst = new Float32Array(INSTANCE_FLOATS)
  lastVertexCount = 0
  lastUploadBytes = 0

  constructor(canvas: HTMLCanvasElement, engine: EngineHandle, revealMs = REVEAL_MS) {
    this.canvas = canvas
    this.batch = new MeshBatch(engine)
    this.revealMs = revealMs
    this.gl = GlRenderer.create(canvas)
    if (!this.gl) console.warn('WebGL 不可用，画布将保持空白')
  }

  // 场景揭示因子：墙钟驱动（与 sim 时钟/暂停/掉帧无关）；换关时 setupTerrain 重置起点
  private reveal(now: number): number {
    if (this.revealMs === 0) return 1
    const t = (now - this.revealStart) / this.revealMs
    if (t <= 0) return 0
    if (t >= 1) return 1
    return t * t * (3 - 2 * t)
  }

  // 渲染可用性：gl 创建失败时由 ui 层告知玩家（画布会保持空白）
  get available(): boolean {
    return this.gl !== null
  }

  // 销毁：GL 资源 + 监听 + 强制释放上下文（每关一个新 context，不显式释放会累积到浏览器活跃上限）
  dispose() {
    this.gl?.destroy()
    this.gl = null
  }

  resize(cssW: number, cssH: number, dpr: number) {
    this.cssW = cssW
    this.cssH = cssH
    // dpr 体现在帧缓冲尺寸上：GL viewport 直接用 canvas 设备像素尺寸
    this.canvas.width = Math.max(1, Math.round(cssW * dpr))
    this.canvas.height = Math.max(1, Math.round(cssH * dpr))
    this.gl?.resizeBg()
    this.bgDirty = true
  }

  toWorld(clientX: number, clientY: number): Vec2 | null {
    const rect = this.canvas.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0) return null
    const wx = (clientX - rect.left - this.ox) / this.scale
    const wy = (clientY - rect.top - this.oy) / this.scale
    const level = this.world
    if (!level) return null
    if (wx < -0.5 || wx > level.w + 0.5 || wy < -0.5 || wy > level.h + 0.5) return null
    return { x: wx, y: wy }
  }

  private world: { w: number; h: number } | null = null

  // 引导帧：worker 就绪前只画天空+太阳光晕（仅依赖世界尺寸的静态层），
  // 消除"进关黑屏一闪"——背景烘焙与正式帧共用同程序同混合，ready 后无缝衔接
  drawBoot(world: { w: number; h: number }) {
    const gl = this.gl
    if (!gl || this.cssW === 0 || this.cssH === 0) return
    const { w, h } = world
    this.world = world
    this.scale = Math.min(this.cssW / w, this.cssH / h)
    this.ox = (this.cssW - w * this.scale) / 2
    this.oy = (this.cssH - h * this.scale) / 2
    const viewL = -this.ox / this.scale
    const viewT = -this.oy / this.scale
    const viewR = viewL + this.cssW / this.scale
    const viewB = viewT + this.cssH / this.scale
    this.drawBackground(gl, viewL, viewT, viewR, viewB, h)
    this.batch.reset()
    gl.draw(this.batch, viewL, viewT, viewR, viewB, 1)
  }

  draw(scene: SceneState) {
    const gl = this.gl
    if (!gl || this.cssW === 0 || this.cssH === 0) return
    const { view, press, now } = scene
    const { w, h } = view.world
    this.world = view.world

    this.scale = Math.min(this.cssW / w, this.cssH / h)
    this.ox = (this.cssW - w * this.scale) / 2
    this.oy = (this.cssH - h * this.scale) / 2
    const viewL = -this.ox / this.scale
    const viewT = -this.oy / this.scale
    const viewR = viewL + this.cssW / this.scale
    const viewB = viewT + this.cssH / this.scale

    // resize/上下文重置会清空背景纹理：纹理缺失也强制重烘焙补帧（自愈）
    this.drawBackground(gl, viewL, viewT, viewR, viewB, h)

    const b = this.batch
    // 当前无相机（恒全图适配）：烘焙窗口恒等于整图，ti0..tj1 比较只在换关/resize 后成立一次——
    // 四分量比较是"未来加相机"的挂点，非每帧视域剔除
    this.drawTerrainPass(gl, b, view.terrain, viewL, viewT, viewR, viewB, now)
    const reveal = this.reveal(now)
    const ribbons = gl.ribbonsReady

    b.reset()
    // 遮挡契约（远→近）：天空+太阳光晕烘焙进背景纹理（一次不透明 blit 最底）→ 气流粒子与轨迹 →
    // 太阳盘面 → 气球（云与地形遮它）→ 云（独立 GLSL 趟：遮粒子与日芒）→ 地形固体填充（云被山体精确遮挡）→ 旗杆 →
    // 旗面/套筒/抵达圆 → 固定源/源/风扇 → 飞机拖尾与飞机（画面顶层，不被地形遮挡）→ 气球爆彩纸 → 按压指示。
    // ribbon 路径把示踪/拖尾从批里拆出独立实例化程序：示踪插在 pass1 批之前、拖尾夹在 pass2 两批之间
    if (!ribbons) this.drawTracers(b, view)
    this.drawSun(b, now)
    this.drawBalloons(b, view)
    const pass1 = b.count
    let ribbonBytes = 0
    let ribbonVerts = 0
    let tracerRows = 0
    if (ribbons) {
      tracerRows = this.fillTracerRibbons(gl, view)
      ribbonBytes += TRACER_ROW_BYTES * TRACER_TEX_ROWS + tracerRows * INSTANCE_FLOATS * 4
      gl.beginFrame(viewL, viewT, viewR, viewB)
      gl.drawTracerLines(viewL, viewT, viewR, viewB, reveal, TRACER_LINE_WIDTH, TRACER_RIBBON_TAPER)
      gl.drawTracerHeads(viewL, viewT, viewR, viewB, reveal, TRACER_HEAD_RADIUS)
      gl.drawBatch(b, viewL, viewT, viewR, viewB, reveal)
    } else {
      gl.draw(b, viewL, viewT, viewR, viewB, reveal)
    }
    gl.drawClouds(this.cloudBuf, this.fillClouds(view.clouds), viewL, viewT, viewR, viewB, view.time, reveal)
    gl.drawTerrain(this.terrainCount, viewL, viewT, viewR, viewB, reveal)
    b.reset()
    this.drawGoalPoles(b, view)
    this.drawGoal(b, view)
    this.drawFixedSources(b, view)
    this.drawSources(b, view, press, now)
    this.drawFans(b, view)
    let trailOn = false
    if (ribbons) {
      const pass2a = b.count
      gl.drawBatch(b, viewL, viewT, viewR, viewB, reveal)
      b.reset()
      trailOn = this.fillTrailRibbon(gl, view)
      if (trailOn) {
        ribbonBytes += TRAIL_ROW_BYTES + INSTANCE_FLOATS * 4
        gl.drawTrailLine(viewL, viewT, viewR, viewB, reveal, PLANE_TRAIL_WIDTH, PLANE_TRAIL_RIBBON_TAPER)
      }
      this.drawPlane(b, view)
      this.drawBursts(b, view)
      if (press && press.kind === 'place') this.drawPress(b, press, now)
      ribbonVerts = tracerRows * (TRACER_RIBBON_SECTIONS * 2 + 4) + (trailOn ? TRAIL_RIBBON_SECTIONS * 2 : 0)
      this.lastVertexCount = pass1 + pass2a + b.count + this.terrainCount + ribbonVerts
      this.lastUploadBytes = (pass1 + pass2a + b.count) * VERTEX_STRIDE * 4 + ribbonBytes
      gl.drawBatch(b, viewL, viewT, viewR, viewB, reveal)
      return
    }
    this.drawPlaneTrail(b, view)
    this.drawPlane(b, view)
    this.drawBursts(b, view)
    if (press && press.kind === 'place') this.drawPress(b, press, now)
    this.lastVertexCount = pass1 + b.count + this.terrainCount
    this.lastUploadBytes = (pass1 + b.count) * VERTEX_STRIDE * 4
    gl.drawBatch(b, viewL, viewT, viewR, viewB, reveal)
  }

  // 背景（天空+太阳光晕）烘焙：光晕完全静态（无 sim.time 依赖）却是动态趟屏占比最大的单项，
  // 并入 FBO 后与逐帧绘制逐像素等价（bakeBg 已开同程序同混合），每帧省 120 顶点上传 + 大屏混合填充
  private drawBackground(gl: GlRenderer, viewL: number, viewT: number, viewR: number, viewB: number, h: number) {
    if (this.bgDirty || gl.bgStale || !gl.bgReady) {
      const bg = this.batch
      bg.reset()
      this.drawSky(bg, viewL, viewT, viewR, viewB, h)
      this.drawSunHalo(bg)
      if (gl.bakeBg(bg, viewL, viewT, viewR, viewB)) {
        this.bgDirty = false
        gl.bgStale = false
      }
    }
  }

  // 地形静态几何：setup（每关）+ bake（场/视域变化才重烘）+ 上传（每次 bake 后）——每帧仅 drawArrays
  private drawTerrainPass(gl: GlRenderer, b: MeshBatch, t: Terrain, viewL: number, viewT: number, viewR: number, viewB: number, now: number) {
    if (t !== this.terrainKey) {
      this.setupTerrain(b, t)
      // 换关：内容层揭示从这里起表（首帧因子 0，内容自天空浮现）
      this.revealStart = now
    }
    const tc = t.cell
    // 格索引映射 = worldToGrid 单源（与 terrain.sample 同式）：烘焙锚点在格心，格 (i,j) 即场采样点
    const ti0 = Math.floor(worldToGrid(viewL, tc, t.originX)) - 1
    const tj0 = Math.floor(worldToGrid(viewT, tc, t.originY)) - 1
    const ti1 = Math.ceil(worldToGrid(viewR, tc, t.originX)) + 1
    const tj1 = Math.ceil(worldToGrid(viewB, tc, t.originY)) + 1
    if (ti0 !== this.ti0 || tj0 !== this.tj0 || ti1 !== this.ti1 || tj1 !== this.tj1) {
      this.terrainCount = b.terrainBake(ti0, tj0, ti1, tj1)
      gl.uploadTerrain(b.terrainData, this.terrainCount)
      this.ti0 = ti0
      this.tj0 = tj0
      this.ti1 = ti1
      this.tj1 = tj1
    }
  }

  private drawSky(b: MeshBatch, viewL: number, viewT: number, viewR: number, viewB: number, h: number) {
    const topBandEnd = Math.min(viewB, 0)
    if (viewT < topBandEnd) b.rect(viewL, viewT, viewR, topBandEnd, ...SKY_TOP, 1)
    const gradTop = Math.max(viewT, 0)
    const gradBottom = Math.min(viewB, h)
    if (gradTop < gradBottom) b.rectVGrad(viewL, gradTop, viewR, gradBottom, ...SKY_TOP, 1, ...SKY_BOTTOM, 1)
    const bottomBandTop = Math.max(viewT, h)
    if (bottomBandTop < viewB) b.rect(viewL, bottomBandTop, viewR, viewB, ...SKY_BOTTOM, 1)
  }

  // SDF 场上传内核（每关一次）：此后 marching squares 在 terrainBake 里切一次 d=0 等值线（静态几何），
  // 每帧仅绘制烘焙输出；配色 = 地表色随入地深度指数渐近混向填充色，采样与物理同源
  private setupTerrain(b: MeshBatch, t: Terrain) {
    // 锚点 = 格心（gridAnchor）：烘焙在格心采样、内核把 field[i,j] 当格点值——对齐后等值线即物理面
    if (!b.terrainSetup(
      t.nx, t.ny, gridAnchor(t.originX, t.cell), gridAnchor(t.originY, t.cell), t.cell,
      GROUND_EDGE[0], GROUND_EDGE[1], GROUND_EDGE[2],
      GROUND_FILL[0], GROUND_FILL[1], GROUND_FILL[2],
      GROUND_DEPTH_LEN,
    )) throw new Error('地形场超出顶点批内核容量')
    b.terrainField.set(t.field)
    this.terrainKey = t
    this.ti0 = NaN
    this.tj0 = NaN
    this.ti1 = NaN
    this.tj1 = NaN
  }

  private drawSunHalo(b: MeshBatch) {
    b.discGrad(SUN_POS[0], SUN_POS[1], SUN_RADIUS * 3, 40, ...SUN, 0.4, ...SUN, 0)
  }

  private drawSun(b: MeshBatch, now: number) {
    const r = SUN_RADIUS + SUN_BREATH_AMP * Math.sin(now / SUN_BREATH_PERIOD)
    b.disc(SUN_POS[0], SUN_POS[1], r, r, 0, 48, ...SUN, 1)
  }

  private fillClouds(clouds: CloudsView): number {
    return fillCloudVerts(clouds, this.cloudBuf)
  }

  private drawGoalPoles(b: MeshBatch, view: RenderView) {
    if (!view.goalsRevealed) return
    const goals = view.goals
    for (let i = 0; i < goals.length; i++) {
      const gy = goals[i].anchorY
      // 底端从 gy - POLE_W/2 起画：圆头帽尖正好落在地面线上（地形填充画在其后，杆身不埋地）
      b.stroke(goals[i].x, gy - POLE_W / 2, goals[i].x, gy - POLE_HEIGHT, POLE_W, ...FLAG_POLE, 1, true)
    }
  }

  // gate 揭示翻转检测：false→true 记录弹入起点；常驻 true（无 gate 关卡）不触发动画。
  // restart 回退 sim 钟：未揭示分支归零起点，k 恒 1 免时间差为负
  private lastRevealed = true
  private goalRevealT = -Infinity
  private goalRevealK(view: RenderView): number {
    if (view.goalsRevealed !== this.lastRevealed) {
      this.lastRevealed = view.goalsRevealed
      this.goalRevealT = view.goalsRevealed ? view.time : -Infinity
    }
    const t = (view.time - this.goalRevealT) / GOAL_REVEAL_S
    if (t <= 0) return 0
    if (t >= 1) return 1
    return t * t * (3 - 2 * t)
  }

  private drawGoal(b: MeshBatch, view: RenderView) {
    const goals = view.goals
    this.ensureFlagState(goals.length)
    // balloonGate 未揭示：幽灵提示（淡虚线圆、无旗无杆），暗示目标存在但暂不判定
    if (!view.goalsRevealed) {
      for (let i = 0; i < goals.length; i++) {
        const g = goals[i]
        b.dashRing(g.x, g.anchorY - GOAL_LIFT, g.r, 1.2, 1.4, 0.28, ...GOAL, GHOST_ALPHA)
      }
      return
    }
    const reveal = this.goalRevealK(view)
    for (let i = 0; i < goals.length; i++) {
      const g = goals[i]
      if (view.visited[i]) continue
      const gy = g.anchorY
      const flagTop = gy - POLE_HEIGHT

      b.dashRing(g.x, gy - GOAL_LIFT, g.r * (0.6 + 0.4 * reveal), 1.2, 1.4, 0.28, ...GOAL, 0.32 * (0.4 + 0.6 * reveal))
      const air = Renderer.tmpAir
      const sv = view.views
      if (sv) {
        // 旗面风 = 场视图采样（同点同语义，与 worker 侧采样等价）
        bilinearSample(
          sv.u, sv.v, sv.t, sv.fxU, sv.fxV,
          view.terrain.nx, view.terrain.ny, view.terrain.cell,
          view.terrain.originX, view.terrain.originY,
          view.ambient.x, view.ambient.y,
          g.x + FLAG_SAMPLE_DX, gy - POLE_HEIGHT + FLAG_SAMPLE_DY,
          air,
        )
      } else {
        air.x = 0
        air.y = 0
      }
      // 一阶滞后趋近当地风；restart 使 view.time 回退，负 dt 会让 k 变负巨值、
      // 状态逐帧炸到 Inf/NaN 后旗面永久消失（Renderer 跨重置持久）——夹到 0
      const dt = Math.max(0, view.time - this.flagT[i])
      this.flagT[i] = view.time
      const k = 1 - Math.exp(-dt * (FLAG_RESPONSE_BASE + Math.hypot(air.x, air.y) * FLAG_RESPONSE_WIND))
      this.flagX[i] += (air.x - this.flagX[i]) * k
      this.flagY[i] += (air.y - this.flagY[i]) * k
      const sx = this.flagX[i]
      const sy = this.flagY[i]
      const u = Math.hypot(sx, sy)
      const uN = Math.min(1.4, u)
      const len = 0.9 + uN * 2.2
      // 方向向量 = 单位方向 × min(1, u/FULL)：u<FULL 时退化为 sx/FULL，随 sx 线性过零，
      // 旗面宽度连续收拢→反向展开，零点无突跳
      const inv = u > 1e-4 ? Math.min(1, u / FLAG_DIR_FULL) / u : 0
      const dx = sx * inv
      const dy = sy * inv
      const droop = 0.85 * Math.exp(-uN * 1.6)
      const wave = (0.1 + uN * 0.45) * Math.sin(view.time * (5 + uN * 4) + i * 1.7)
      const tipX = g.x + dx * len - dy * wave
      const tipY = flagTop + dy * len * 0.55 + droop * len + dx * wave
      b.tri(g.x, flagTop, tipX, tipY, g.x, flagTop + POLE_FABRIC_LEN, ...GOAL, 1)
      // 套筒：纯胶囊（两端圆润），贴杆几乎同粗，静止不随风动，夺旗时与旗面一同消失
      // 顶帽尖在 flagTop - POLE_W/2：正好盖住旗杆圆头帽尖（杆帽伸出杆身 POLE_W/2）；
      // 底帽尖在 flagTop + POLE_FABRIC_LEN + POLE_W/2：与顶侧对称，帽尖距旗面上下边同为 POLE_W/2
      const sr = SLEEVE_W / 2
      b.stroke(g.x, flagTop - POLE_W / 2 + sr, g.x, flagTop + SLEEVE_LEN, SLEEVE_W, ...GOAL, 1, true)
    }
  }

  private flagX = new Float32Array(0)
  private flagY = new Float32Array(0)
  private flagT = new Float32Array(0)

  private ensureFlagState(n: number) {
    if (this.flagX.length >= n) return
    this.flagX = new Float32Array(n)
    this.flagY = new Float32Array(n)
    this.flagT = new Float32Array(n)
    this.flagT.fill(-Infinity)
  }

  // 气球（锚定障碍）：椭圆球体 + 高光 + 系留细绳；位置已含风摆偏移（物理驱动，无假动画）。
  // 爆后不画（彩纸接管消失瞬间）；爆反馈由 controller diff 快照触发

  private drawBalloons(b: MeshBatch, view: RenderView) {
    const list = view.balloons
    for (let i = 0; i < list.length; i++) {
      const bl = list[i]
      if (!bl.alive) continue
      const c = balloonColor(i)
      // 倾角方向 = 锚点−球心混入下垂（静息时竖直；摆动时朝隐形锚点微倾）
      let sx = bl.ax - bl.x
      let sy = bl.ay - bl.y + bl.r * BALLOON_STRING_DROP
      const sm = Math.sqrt(sx * sx + sy * sy)
      if (sm > 0) {
        sx /= sm
        sy /= sm
      } else {
        sx = 0
        sy = 1
      }
      const rot = Math.min(BALLOON_TILT_MAX, Math.max(-BALLOON_TILT_MAX, Math.atan2(sx, sy) * BALLOON_TILT_K))
      const cos = Math.cos(rot)
      const sin = Math.sin(rot)
      const rx = bl.r * 0.92
      const ry = bl.r * 1.08
      b.disc(bl.x, bl.y, rx, ry, rot, 28, ...c, 0.95)
      // 高光随球体一起倾转（局部偏移旋转）
      const hx = -rx * 0.32
      const hy = -ry * 0.38
      b.disc(bl.x + hx * cos - hy * sin, bl.y + hx * sin + hy * cos, rx * 0.2, ry * 0.28, rot - 0.5, 12, ...PAPER, 0.5)
      // 细绳：刚性系在球底（身轴末端），沿身轴绷直伸出随球同摆，实色单段无渐变
      const kx = bl.x - sin * ry * 0.94
      const ky = bl.y + cos * ry * 0.94
      b.stroke(
        kx, ky,
        kx - sin * bl.r * BALLOON_STRING_LEN, ky + cos * bl.r * BALLOON_STRING_LEN,
        BALLOON_STRING_WIDTH, INK_DARK[0], INK_DARK[1], INK_DARK[2], BALLOON_STRING_ALPHA,
      )
    }
  }

  // 爆彩纸：controller 检测快照 alive 翻转后调 burst 注入；此处按 sim 钟推进（暂停同步冻结），
  // restart 时钟回退则清空残粒（新局从干净画面开始）
  private bursts = new Bursts()
  private burstT = 0

  burst(x: number, y: number, r: number, color: readonly [number, number, number]) {
    this.bursts.spawn(x, y, r, color)
  }

  private drawBursts(b: MeshBatch, view: RenderView) {
    let dt = view.time - this.burstT
    this.burstT = view.time
    if (dt < 0) {
      this.bursts.clear()
      dt = 0
    } else if (dt > 0.05) dt = 0.05
    this.bursts.step(dt)
    const bs = this.bursts
    for (let i = 0; i < bs.capacity; i++) {
      const k = bs.retention(i)
      if (k <= 0) continue
      const s = 0.14 + 0.2 * k
      b.disc(bs.x[i], bs.y[i], s, s, 0, 8, bs.cr[i], bs.cg[i], bs.cb[i], k)
    }
  }

  // 固定源形象化（#29）：热源 = 篝火（圆润泪滴火苗 + 底座），冷源 = 空调（圆角机身 + 圆环出风口）——封闭圆润、简约优雅，不复用玩家源圆盘样式
  private drawFixedSources(b: MeshBatch, view: RenderView) {
    for (const s of view.fixedSources) {
      if (s.kind === 'hot') this.drawCampfire(b, view, s.x, s.y)
      else this.drawAC(b, s.x, s.y)
    }
  }

  // 尺寸/形象/动画与功率无关（power 只影响注入热量），避免"改个功率道具忽大忽小"
  private drawCampfire(b: MeshBatch, view: RenderView, x: number, y: number) {
    b.discGrad(x, y, 2.2, 16, ...HOT, 0.16, ...HOT, 0)
    // 底座：一块圆润坐垫
    b.disc(x, y + 0.1, 1.3, 0.45, 0, 16, ...INK_DARK, 0.28)
    // 火苗：圆头圆尾的泪滴（外橙内黄），摇曳轻微缩放
    const flicker = 1 + 0.12 * Math.sin(view.time * 9) + 0.06 * Math.sin(view.time * 15.7 + 1.3)
    b.stroke(x, y - 0.2 * flicker, x, y - 1.2 * flicker, 0.9 * flicker, ...FLAME_OUTER, 0.95, true)
    b.stroke(x, y - 0.2 * flicker, x, y - 0.85 * flicker, 0.5 * flicker, ...FLAME_INNER, 1, true)
  }

  private drawAC(b: MeshBatch, x: number, y: number) {
    const hw = 1.5
    const hh = 0.8
    // 冷光（含蓄）
    b.discGrad(x, y, 2.4, 16, ...COLD, 0.14, ...COLD, 0)
    // 圆角机身：白底 + 四角圆盘（角半径 = hh，全圆角）
    b.rect(x - hw, y - hh, x + hw, y + hh, ...PAPER, 1)
    for (const [cx, cy] of [[-hw, -hh], [hw, -hh], [-hw, hh], [hw, hh]] as const) {
      b.disc(x + cx, y + cy, hh, hh, 0, 16, ...PAPER, 1)
    }
    // 圆形出风口：同心圆环
    b.ring(x, y, 0.85, 0.85, 0, 20, 0.18, ...INK_DARK, 0.38)
    b.ring(x, y, 0.55, 0.55, 0, 20, 0.15, ...INK_DARK, 0.28)
    // 指示灯
    b.disc(x, y, 0.2, 0.2, 0, 10, ...COLD, 0.9)
  }

  private drawSources(b: MeshBatch, view: RenderView, press: PressVisual | null, now: number) {
    for (const s of view.sources) {
      const grabbed = press?.kind === 'remove' && press.sourceId === s.id
      // 生长动画按墙钟推进：暂停/冻结时 sim 时钟不走，born 差值恒 0 会隐形
      const pop = Math.max(0, 1 - Math.exp(-(now - s.wallBorn) * SOURCE_POP_RATE))
      const pulse = 1 + 0.05 * Math.sin(view.time * 4 + s.id * 1.7)
      const c = s.kind === 'hot' ? HOT : COLD

      if (pop > VISIBLE_ALPHA) {
        b.discGrad(s.x, s.y, SOURCE_GLOW_RADIUS * pop, 24, ...c, 0.32, ...c, 0)
      }

      const coreR = SOURCE_CORE_RADIUS * pop * pulse * (grabbed ? 1.18 : 1)
      b.disc(s.x, s.y, coreR, coreR, 0, 24, ...PAPER, 1)
      b.ring(s.x, s.y, coreR, coreR, 0, 24, 0.34, ...c, 0.9)
      b.disc(s.x, s.y, 0.42 * pop, 0.42 * pop, 0, 16, ...c, 0.95)

      if (grabbed) b.dashRing(s.x, s.y, 2.2, 0.9, 1.1, 0.24, ...INK_DARK, 0.55)
    }
  }

  private drawFans(b: MeshBatch, view: RenderView) {
    for (const f of view.fans) {
      const dir = fanDirection(f, view.time)
      const cd = Math.cos(dir)
      const sd = Math.sin(dir)
      // 叶盘 3D 圆投影为椭圆：长轴 ⊥ dir、短轴沿 dir（短/长 = FAN_ELLIPSE_K）。
      // 玩家视角 ≈ 进气侧（-dir），φ 递增 = 画布顺时针（真实风扇进气面旋转方向）
      const rot = dir + Math.PI / 2
      b.disc(f.x, f.y, FAN_HOUSING_RADIUS, FAN_HOUSING_RADIUS * FAN_ELLIPSE_K, rot, 24, ...INK_DARK, 0.18)
      b.disc(f.x, f.y, FAN_FACE_RADIUS, FAN_FACE_RADIUS * FAN_ELLIPSE_K, rot, 20, ...PAPER, 1)
      // 三片扇叶：中心对称 120° 等分，叶端沿椭圆轨迹（长轴单位 ⊥dir = (-sd, cd)）
      const ax = -sd
      const ay = cd
      for (let k = 0; k < 3; k++) {
        const a = view.time * FAN_SPIN_RATE + (k * Math.PI * 2) / 3
        const ca = Math.cos(a)
        const sa = Math.sin(a)
        const tx = f.x + FAN_BLADE_LEN * (ca * ax - FAN_ELLIPSE_K * sa * cd)
        const ty = f.y + FAN_BLADE_LEN * (ca * ay - FAN_ELLIPSE_K * sa * sd)
        b.stroke(f.x, f.y, tx, ty, FAN_BLADE_WIDTH, ...INK_DARK, 0.72, true)
      }
      b.ring(f.x, f.y, FAN_FACE_RADIUS, FAN_FACE_RADIUS * FAN_ELLIPSE_K, rot, 20, 0.3, ...INK_DARK, 0.5)
      // 朝向箭头：沿 dir 伸出椭圆短轴端（气流方向即箭头指向，摇头风扇整体随朝向摆动）；垂直于 dir 的单位 = (ax, ay)
      const nx = cd * (FAN_HOUSING_RADIUS * FAN_ELLIPSE_K + 0.35)
      const ny = sd * (FAN_HOUSING_RADIUS * FAN_ELLIPSE_K + 0.35)
      b.tri(
        f.x + nx + ax * 0.28, f.y + ny + ay * 0.28,
        f.x + nx - ax * 0.28, f.y + ny - ay * 0.28,
        f.x + nx * 1.55, f.y + ny * 1.55,
        ...INK_DARK, 0.55,
      )
    }
  }

  private static tmpAir = { x: 0, y: 0 }

  private drawTracers(b: MeshBatch, view: RenderView) {
    const v = view.views
    if (!v) return
    const { tracerX, tracerY, life, maxLife, trailX, trailY, trailT, trailN } = v
    const t = view.terrain
    const air = Renderer.tmpAir
    const amb = view.ambient
    // 可见粒子直写内核批量缓冲（定长记录），末尾单调用 tessellate：每帧跨界从 ~800 次降到 1 次
    const buf = b.tracerData
    const stride = b.tracerStride
    const cap = b.tracerCap
    // 定长记录点数上限（头点占末位）：写入钳制，防越界写跨记录串扰（内核侧另有镜像钳制）
    const maxPts = (stride - 5) / 3
    const trailLen = TRAIL_LEN
    let m = 0
    for (let i = 0; i < TRACER_COUNT && m < cap; i++) {
      // 粒子包络（与 particles.ts envelope 同源）：出生渐入、临死渐出
      const age = maxLife[i] - life[i]
      const env = Math.min(1, age / TRACER_FADE_IN, life[i] / TRACER_FADE_OUT)
      if (env <= VISIBLE_ALPHA) continue
      // 零拷贝采样：直读共享内存流体场（环境风 = 基场×强度，与 wasm 采样同构）；
      // 着色用总温度 = 场温 + 环境偏置（与内核 sampleTemp/浮力同一事实源）
      const temp =
        bilinearSample(
          v.u, v.v, v.t, v.fxU, v.fxV, t.nx, t.ny, t.cell, t.originX, t.originY,
          amb.x, amb.y, tracerX[i], tracerY[i], air,
        ) + amb.t
      const sp2 = air.x * air.x + air.y * air.y
      const u = Math.tanh(Math.abs(temp) / AIR_SOFT)
      const to = temp >= 0 ? HOT : COLD
      const cr = mix(AIR_AMBIENT[0], to[0], u)
      const cg = mix(AIR_AMBIENT[1], to[1], u)
      const cb = mix(AIR_AMBIENT[2], to[2], u)
      const headAlpha = mix(HEAD_ALPHA_AMBIENT, HEAD_ALPHA_STRONG, u) * env
      const lineAlpha = mix(LINE_ALPHA_AMBIENT, LINE_ALPHA_COLORED, u)

      const off = m * stride
      buf[off] = cr
      buf[off + 1] = cg
      buf[off + 2] = cb
      buf[off + 4] = headAlpha
      let np = 0
      // 头点占末位：拖尾点最多 maxPts−1（写入钳制，与内核 b_tracers 的读取钳制成对）
      const n = Math.min(trailN[i], maxPts - 1)
      if (n > 0) {
        const gust = GUST_BASE + GUST_BOOST * Math.min(1, Math.sqrt(sp2) / GUST_FULL_SPEED)
        const base = i * trailLen
        for (let k = 0; k < n; k++) {
          const po = off + 5 + np * 3
          buf[po] = trailX[base + k]
          buf[po + 1] = trailY[base + k]
          // trailT 以 sim 时间写入，淡出用同钟读，避免倍速下与 wall clock 漂移
          const a = fadeRetention(view.time, trailT[base + k], TRAIL_FADE_T) * env * gust
          const tail = tailFade(k, TRACER_TAIL_SEGS)
          buf[po + 2] = a > 0 ? Math.min(1, a) * lineAlpha * tail : 0
          np++
        }
      }
      const po = off + 5 + np * 3
      buf[po] = tracerX[i]
      buf[po + 1] = tracerY[i]
      // 头部顶点 alpha=0：线带恰在头心淡尽，头部圆盘独享混合——避免线带与圆盘重叠区双混发深
      buf[po + 2] = 0
      np++
      buf[off + 3] = np
      m++
    }
    b.tracers(m, TRACER_LINE_WIDTH, TRACER_HEAD_RADIUS)
  }

  // ribbon 路径示踪数据组装（drawTracers 的打包镜像）：per-point 只存时间淡出×尾段渐变（8bit），
  // 包络/阵风/线宽透明度折入实例 alphaScale（float 无量化损失）；返回可见行数
  private fillTracerRibbons(gl: GlRenderer, view: RenderView): number {
    const v = view.views
    if (!v) {
      gl.updateTracerRibbons(this.tracerTexData, this.tracerInst, 0)
      return 0
    }
    const { tracerX, tracerY, life, maxLife, trailX, trailY, trailT, trailN } = v
    const t = view.terrain
    const air = Renderer.tmpAir
    const amb = view.ambient
    const tex = this.tracerTexData
    const inst = this.tracerInst
    let m = 0
    for (let i = 0; i < TRACER_COUNT; i++) {
      const age = maxLife[i] - life[i]
      const env = Math.min(1, age / TRACER_FADE_IN, life[i] / TRACER_FADE_OUT)
      if (env <= VISIBLE_ALPHA) continue
      const temp =
        bilinearSample(
          v.u, v.v, v.t, v.fxU, v.fxV, t.nx, t.ny, t.cell, t.originX, t.originY,
          amb.x, amb.y, tracerX[i], tracerY[i], air,
        ) + amb.t
      const sp2 = air.x * air.x + air.y * air.y
      const u = Math.tanh(Math.abs(temp) / AIR_SOFT)
      const to = temp >= 0 ? HOT : COLD
      const cr = mix(AIR_AMBIENT[0], to[0], u)
      const cg = mix(AIR_AMBIENT[1], to[1], u)
      const cb = mix(AIR_AMBIENT[2], to[2], u)
      const headAlpha = mix(HEAD_ALPHA_AMBIENT, HEAD_ALPHA_STRONG, u) * env
      const lineAlpha = mix(LINE_ALPHA_AMBIENT, LINE_ALPHA_COLORED, u)
      const gust = GUST_BASE + GUST_BOOST * Math.min(1, Math.sqrt(sp2) / GUST_FULL_SPEED)

      const rowBase = m * TRACER_ROW_BYTES
      let np = 0
      const n = Math.min(trailN[i], TRAIL_LEN)
      if (n > 0) {
        const base = i * TRAIL_LEN
        for (let k = 0; k < n; k++) {
          const fade = fadeRetention(view.time, trailT[base + k], TRAIL_FADE_T) * tailFade(k, TRACER_TAIL_SEGS)
          packPoint(tex, rowBase + np * POINT_BYTES, trailX[base + k], trailY[base + k], fade)
          np++
        }
      }
      // 头点 alpha=0：线带恰在头心淡尽，头圆盘独享混合（同回落路径语义）
      packPoint(tex, rowBase + np * POINT_BYTES, tracerX[i], tracerY[i], 0)
      np++

      const io = m * INSTANCE_FLOATS
      inst[io] = m
      inst[io + 1] = np
      inst[io + 2] = env * gust * lineAlpha
      inst[io + 3] = headAlpha
      inst[io + 4] = cr
      inst[io + 5] = cg
      inst[io + 6] = cb
      inst[io + 7] = 0
      m++
    }
    gl.updateTracerRibbons(tex, inst, m)
    return m
  }

  // 拖尾scratch：可见窗原点 + 细分点两套缓冲，生命周期内只增不缩，每帧零分配
  private trailPts = new Float32Array(0)
  private trailFade = new Float32Array(0)
  private trailSmooth = new Float32Array(0)
  private trailSmoothFade = new Float32Array(0)

  // 单条折线带（miter 接头）+ 逐点线性 alpha：无逐段恒定 alpha 的阶梯突变、无平头接头缺口；
  // 尾端空间淡出与时间淡出取小，最旧端 alpha 恒为 0，消失如融化而非切断。
  // Catmull-Rom 中点细分：快速大幅转向时每 tick 仅一点、折角尖锐——相邻段中点插入
  // （(−P0+9P1+9P2−P3)/16，过原采样点）抹平折线感
  private drawPlaneTrail(b: MeshBatch, view: RenderView) {
    const trail = view.planeTrail
    const n = trail.count
    if (n === 0) return
    // 可见窗：两种淡出均随 k 单调不降，裁去头部 alpha≈0 的点（免无效 tessellate）
    let s = 0
    while (
      s < n &&
      Math.min(fadeRetention(trail.time, trail.tt[s], PLANE_TRAIL_FADE), tailFade(s, PLANE_TRAIL_TAIL_SEGS)) <= VISIBLE_ALPHA
    ) s++
    const v = n - s + 1 // 可见采样点 + 追加的飞机位点
    if (v < 2) return
    if (this.trailPts.length < v * 2) {
      this.trailPts = new Float32Array(v * 2)
      this.trailFade = new Float32Array(v)
      this.trailSmooth = new Float32Array((v * 2 - 1) * 2)
      this.trailSmoothFade = new Float32Array(v * 2 - 1)
    }
    const pts = this.trailPts
    const fade = this.trailFade
    for (let k = 0; k < n - s; k++) {
      const j = s + k
      pts[k * 2] = trail.tx[j]
      pts[k * 2 + 1] = trail.ty[j]
      fade[k] = 0.5 * Math.min(fadeRetention(trail.time, trail.tt[j], PLANE_TRAIL_FADE), tailFade(j, PLANE_TRAIL_TAIL_SEGS))
    }
    const p = view.plane
    pts[(v - 1) * 2] = p.x
    pts[(v - 1) * 2 + 1] = p.y
    fade[v - 1] = fade[v - 2]
    const m = v * 2 - 1
    if (m > POLYLINE_PTS_MAX) {
      // 防御：细分超暂存区则回落原折线（可见窗上限下理论不可达）
      b.polylineFade(pts, v * 2, PLANE_TRAIL_WIDTH, TRAIL_INK[0], TRAIL_INK[1], TRAIL_INK[2], fade)
      return
    }
    const out = this.trailSmooth
    const outF = this.trailSmoothFade
    let w = 0
    for (let k = 0; k < v; k++) {
      out[w * 2] = pts[k * 2]
      out[w * 2 + 1] = pts[k * 2 + 1]
      outF[w] = fade[k]
      w++
      if (k < v - 1) {
        const k0 = k > 0 ? k - 1 : 0
        const k3 = k + 2 < v ? k + 2 : v - 1
        out[w * 2] = (-pts[k0 * 2] + pts[k * 2] * 9 + pts[(k + 1) * 2] * 9 - pts[k3 * 2]) / 16
        out[w * 2 + 1] = (-pts[k0 * 2 + 1] + pts[k * 2 + 1] * 9 + pts[(k + 1) * 2 + 1] * 9 - pts[k3 * 2 + 1]) / 16
        outF[w] = (fade[k] + fade[k + 1]) * 0.5
        w++
      }
    }
    b.polylineFade(out, m * 2, PLANE_TRAIL_WIDTH, TRAIL_INK[0], TRAIL_INK[1], TRAIL_INK[2], outF)
  }

  // ribbon 路径拖尾组装（drawPlaneTrail 的打包镜像）：可见窗扫描同口径，fade 公式同源；
  // 无可见点返回 false（draw 不拉实例）
  private fillTrailRibbon(gl: GlRenderer, view: RenderView): boolean {
    const trail = view.planeTrail
    const n = trail.count
    if (n === 0) return false
    let s = 0
    while (
      s < n &&
      Math.min(fadeRetention(trail.time, trail.tt[s], PLANE_TRAIL_FADE), tailFade(s, PLANE_TRAIL_TAIL_SEGS)) <= VISIBLE_ALPHA
    ) s++
    const v = n - s + 1 // 可见采样点 + 追加的飞机位点
    if (v < 2 || v > TRAIL_RIBBON_MAX_POINTS) return false
    const tex = this.trailTexData
    const fade = (j: number) =>
      0.5 * Math.min(fadeRetention(trail.time, trail.tt[j], PLANE_TRAIL_FADE), tailFade(j, PLANE_TRAIL_TAIL_SEGS))
    for (let k = 0; k < n - s; k++) {
      const j = s + k
      packPoint(tex, k * POINT_BYTES, trail.tx[j], trail.ty[j], fade(j))
    }
    const p = view.plane
    packPoint(tex, (v - 1) * POINT_BYTES, p.x, p.y, fade(n - 1))
    const inst = this.trailInst
    inst[0] = 0
    inst[1] = v
    inst[2] = 1
    inst[3] = 0
    inst[4] = TRAIL_INK[0]
    inst[5] = TRAIL_INK[1]
    inst[6] = TRAIL_INK[2]
    inst[7] = 0
    gl.updateTrailRibbon(tex, inst)
    return true
  }

  private planeWorld = new Float32Array(8)

  private drawPlane(b: MeshBatch, view: RenderView) {
    const p = view.plane
    const cos = Math.cos(p.angle)
    const sin = Math.sin(p.angle)
    const w = this.planeWorld
    for (let i = 0; i < 4; i++) {
      const [lx, ly] = PLANE_LOCAL[i]
      w[i * 2] = p.x + lx * cos - ly * sin
      w[i * 2 + 1] = p.y + lx * sin + ly * cos
    }

    b.tri(w[0], w[1], w[2], w[3], w[4], w[5], ...PAPER, 1)
    b.tri(w[0], w[1], w[4], w[5], w[6], w[7], ...PAPER, 1)
    for (let i = 0; i < 4; i++) {
      const a = PLANE_OUTLINE[i] * 2
      const c = PLANE_OUTLINE[i + 1] * 2
      b.stroke(w[a], w[a + 1], w[c], w[c + 1], 0.16, ...INK_DARK, 0.5, true)
    }
    b.stroke(w[0], w[1], w[4], w[5], 0.12, ...INK_DARK, 0.26)
  }

  private drawPress(b: MeshBatch, press: PressVisual, now: number) {
    const progress = Math.min(1, (now - press.start) / LONG_PRESS_MS)
    b.disc(press.x, press.y, 1.5, 1.5, 0, 24, ...HOT, 0.12)
    b.ring(press.x, press.y, 1.5, 1.5, 0, 24, 0.26, ...HOT, 0.75)
    if (progress > 0.04) {
      b.arc(
        press.x, press.y, 2.2,
        -Math.PI / 2, -Math.PI / 2 + progress * Math.PI * 2, 24, 0.4,
        ...COLD, 0.9,
      )
    }
  }
}
