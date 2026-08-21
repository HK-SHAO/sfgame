import { MeshBatch, VERTEX_STRIDE } from './batch.ts'
import {
  TRACER_ROW_BYTES, TRACER_TEX_COLS, TRACER_TEX_ROWS, TRAIL_TEX_COLS,
} from './ribbons.ts'

const VS = `
attribute vec2 aPos;
attribute vec4 aColor;
uniform vec4 uView;
varying vec4 vColor;
void main() {
  vec2 t = (aPos - uView.xy) / uView.zw;
  gl_Position = vec4(t.x * 2.0 - 1.0, 1.0 - t.y * 2.0, 0.0, 1.0);
  vColor = aColor;
}
`

const FS = `
precision mediump float;
varying vec4 vColor;
uniform float uReveal;
void main() {
  gl_FragColor = vec4(vColor.rgb, vColor.a * uReveal);
}
`

const TEX_VS = `
attribute vec2 aPos;
attribute vec2 aUV;
uniform vec4 uView;
varying vec2 vUV;
void main() {
  vec2 t = (aPos - uView.xy) / uView.zw;
  gl_Position = vec4(t.x * 2.0 - 1.0, 1.0 - t.y * 2.0, 0.0, 1.0);
  vUV = aUV;
}
`

const TEX_FS = `
precision mediump float;
uniform sampler2D uTex;
varying vec2 vUV;
void main() {
  gl_FragColor = texture2D(uTex, vUV);
}
`

// 云专用程序：每朵云一个四边形，片元程序化积云（iq 式值噪声调制椭圆边界）——
// 顶点数与轮廓复杂度解耦，柔和边缘在片元完成，MSAA 无关
const CLOUD_VS = `
attribute vec2 aPos;
attribute vec4 aData;
uniform vec4 uView;
varying vec4 vData;
void main() {
  vec2 t = (aPos - uView.xy) / uView.zw;
  gl_Position = vec4(t.x * 2.0 - 1.0, 1.0 - t.y * 2.0, 0.0, 1.0);
  vData = aData;
}
`

const CLOUD_FS = `
precision mediump float;
varying vec4 vData;
uniform float uTime;
uniform float uReveal;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
void main() {
  vec2 uv = vData.xy;
  vec2 q = uv * 2.0 - 1.0;
  // 两 octave：低频塑轮廓凸起、高频加蓬感；时间慢漂移使云“活”
  float n = 0.62 * vnoise(uv * 4.5 + vData.w) + 0.38 * vnoise(uv * 9.0 - vData.w + uTime * 0.06);
  // 椭圆基 + 噪声调制边界 + 底边压平（积云上蓬下平）；基椭圆在四边形边界处 d≥1.1，
  // 最坏噪声（−0.4）下可见轮廓也不出四边形，无直边裁切感
  float d = length(q * vec2(1.35, 1.5)) + (n - 0.5) * 0.8 + max(0.0, q.y - 0.15) * 0.9;
  float a = smoothstep(0.92, 0.45, d) * vData.z;
  if (a < 0.01) discard;
  gl_FragColor = vec4(1.0, 1.0, 0.996, a * uReveal);
}
`

// ribbon 程序：轨迹控制点打包成 RGBA8 点纹理（xy 各 16bit 定点 + alpha 8bit），
// 每条轨迹一个实例：顶点着色器取 4 邻点做 Catmull-Rom 求值与切向展开成带——
// 曲线求值密度与 tick 采样率解耦（高速转向天然平滑），CPU 零 tessellate、上传量降一个数量级。
// 头点圆盘同程序另一模式（quad + 片元圆 SDF 软边）。与云程序同哲学：形状进着色器、宿主只发最小数据
const RIBBON_VS = `
attribute vec2 aComb;
attribute vec4 aInst0;
attribute vec4 aInst1;
uniform sampler2D uPts;
uniform vec2 uTexel;
// 跨阶段 uniform 精度须一致：VS 默认 highp、FS 无 highp 时 mediump，显式钉 mediump 免链接失败
uniform mediump vec2 uMode;
uniform vec2 uSize;
uniform vec4 uView;
varying float vAlpha;
varying vec2 vC;
varying vec3 vColor;
vec2 ptAt(float row, float p) {
  vec4 t = texture2D(uPts, vec2(p * 2.0 + 0.5, row + 0.5) * uTexel);
  return vec2(
    (t.r * 65280.0 + t.g * 255.0) * (256.0 / 65535.0) - 64.0,
    (t.b * 65280.0 + t.a * 255.0) * (256.0 / 65535.0) - 64.0);
}
float alphaAt(float row, float p) {
  return texture2D(uPts, vec2(p * 2.0 + 1.5, row + 0.5) * uTexel).r;
}
vec2 crPos(vec2 p0, vec2 p1, vec2 p2, vec2 p3, float f) {
  float f2 = f * f;
  return 0.5 * (2.0 * p1 + (p2 - p0) * f
    + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * f2
    + (3.0 * p1 - p0 - 3.0 * p2 + p3) * f2 * f);
}
vec2 crTan(vec2 p0, vec2 p1, vec2 p2, vec2 p3, float f) {
  return 0.5 * ((p2 - p0)
    + 2.0 * (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * f
    + 3.0 * (3.0 * p1 - p0 - 3.0 * p2 + p3) * f * f);
}
void main() {
  float row = aInst0.x;
  float n = aInst0.y;
  vColor = aInst1.rgb;
  vC = aComb;
  if (uMode.x > 0.5) {
    vec2 pos = ptAt(row, n - 1.0) + aComb * uSize.y;
    vec2 t = (pos - uView.xy) / uView.zw;
    gl_Position = vec4(t.x * 2.0 - 1.0, 1.0 - t.y * 2.0, 0.0, 1.0);
    vAlpha = aInst0.w;
    return;
  }
  if (n < 2.0) {
    gl_Position = vec4(0.0, 0.0, 0.0, 1.0);
    vAlpha = 0.0;
    return;
  }
  float ft = aComb.x * (n - 1.0);
  float k = floor(ft);
  float f = ft - k;
  float k2 = min(k + 1.0, n - 1.0);
  vec2 p0 = ptAt(row, max(k - 1.0, 0.0));
  vec2 p1 = ptAt(row, k);
  vec2 p2 = ptAt(row, k2);
  vec2 p3 = ptAt(row, min(k + 2.0, n - 1.0));
  vec2 pos = crPos(p0, p1, p2, p3, f);
  vec2 d = crTan(p0, p1, p2, p3, f);
  float len = length(d);
  vec2 nn = len > 1e-6 ? vec2(-d.y, d.x) / len : vec2(0.0, 1.0);
  pos += nn * (uSize.x * (1.0 - uMode.y * (1.0 - aComb.x)) * 0.5) * aComb.y;
  vec2 t = (pos - uView.xy) / uView.zw;
  gl_Position = vec4(t.x * 2.0 - 1.0, 1.0 - t.y * 2.0, 0.0, 1.0);
  vAlpha = mix(alphaAt(row, k), alphaAt(row, k2), f) * aInst0.z;
}
`

const RIBBON_FS = `
precision mediump float;
uniform vec2 uMode;
uniform float uReveal;
varying float vAlpha;
varying vec2 vC;
varying vec3 vColor;
void main() {
  // 带模式：横向软边（abs(side)）；头点模式：圆 SDF 软边（length(corner)）
  float edge = uMode.x > 0.5
    ? smoothstep(1.0, 0.7, length(vC))
    : 1.0 - smoothstep(0.55, 1.0, abs(vC.y));
  float a = vAlpha * edge * uReveal;
  if (a < 0.004) discard;
  gl_FragColor = vec4(vColor, a);
}
`

// ribbon 条带横截面数（静态 comb）：示踪短轨迹 40、飞机拖尾长轨迹 160；
// 着色器曲线求值与采样率解耦，截面数只决定视觉平滑度上限
export const TRACER_RIBBON_SECTIONS = 40
export const TRAIL_RIBBON_SECTIONS = 160

interface RibbonProgram {
  program: WebGLProgram
  aComb: number
  aInst0: number
  aInst1: number
  uPts: WebGLUniformLocation | null
  uTexel: WebGLUniformLocation | null
  uMode: WebGLUniformLocation | null
  uSize: WebGLUniformLocation | null
  uView: WebGLUniformLocation | null
  uReveal: WebGLUniformLocation | null
}

interface TexProgram {
  program: WebGLProgram
  aPos: number
  aUV: number
  uView: WebGLUniformLocation | null
  uTex: WebGLUniformLocation | null
}

interface CloudProgram {
  program: WebGLProgram
  aPos: number
  aData: number
  uView: WebGLUniformLocation | null
  uTime: WebGLUniformLocation | null
  uReveal: WebGLUniformLocation | null
}

export class GlRenderer {
  private gl: WebGL2RenderingContext
  private canvas: HTMLCanvasElement
  private initOk = false
  private program: WebGLProgram | null = null
  private buffer: WebGLBuffer | null = null
  private aPos = 0
  private aColor = 0
  private uView: WebGLUniformLocation | null = null
  private uReveal: WebGLUniformLocation | null = null
  private tex: TexProgram | null = null
  private texBuffer: WebGLBuffer | null = null
  private cloud: CloudProgram | null = null
  private cloudBuffer: WebGLBuffer | null = null
  private terrainBuffer: WebGLBuffer | null = null
  private quadData = new Float32Array(24)
  private bgTexture: WebGLTexture | null = null
  private bgFbo: WebGLFramebuffer | null = null
  private uploadedBytes = 0
  private lost = false
  private ribbon: RibbonProgram | null = null
  private combTracer: WebGLBuffer | null = null
  private combTrail: WebGLBuffer | null = null
  private combHead: WebGLBuffer | null = null
  private ribbonInst: WebGLBuffer | null = null
  private tracerTex: WebGLTexture | null = null
  private trailTex: WebGLTexture | null = null
  private tracerRows = 0
  // VAO：每程序+缓冲组合的属性态（含实例 divisor）一次录制，绘制只 bind 免重复设置，
  // divisor 不再是全局态污染风险
  private vaoBatch: WebGLVertexArrayObject | null = null
  private vaoTerrain: WebGLVertexArrayObject | null = null
  private vaoTex: WebGLVertexArrayObject | null = null
  private vaoCloud: WebGLVertexArrayObject | null = null
  private vaoRibbonTracer: WebGLVertexArrayObject | null = null
  private vaoRibbonTrail: WebGLVertexArrayObject | null = null
  private vaoRibbonHead: WebGLVertexArrayObject | null = null
  bgStale = false
  get bgReady(): boolean {
    return this.bgTexture !== null
  }

  private constructor(canvas: HTMLCanvasElement, gl: WebGL2RenderingContext) {
    this.canvas = canvas
    this.gl = gl
    canvas.addEventListener('webglcontextlost', this.onLost)
    canvas.addEventListener('webglcontextrestored', this.onRestored)
    this.initOk = this.init()
  }

  private onLost = (e: Event) => {
    e.preventDefault()
    this.lost = true
  }

  private onRestored = () => {
    this.lost = false
    if (!this.init()) {
      console.error('WebGL 资源重建失败，渲染已暂停')
      return
    }
    this.resizeBg()
    this.bgStale = true
  }

  // WebGL2-only：instancing 与顶点纹理（规范保证 ≥16 单元）皆核心能力，无扩展探测；
  // 不支持的设备（iOS 14−等）走明示屏（sf-unsupported reason=webgl），绝不静默降级。
  // MSAA 全平台开启（视觉一致，不按平台预降档）；iOS Metal 后端的额外开销由 governor 实测兜底
  // 失败携带原因文本：宿主把它送上明示屏，方便开发者定位
  static create(canvas: HTMLCanvasElement): { gl: GlRenderer | null; error: string } {
    const opts: WebGLContextAttributes = {
      alpha: false,
      antialias: true,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
    }
    const gl = canvas.getContext('webgl2', opts)
    if (!gl) return { gl: null, error: 'WebGL 2 上下文创建失败' }
    const r = new GlRenderer(canvas, gl)
    if (!r.initOk) {
      // 着色器/VAO 初始化失败 = 渲染不可用：释放上下文走明示屏
      r.destroy()
      return { gl: null, error: 'WebGL 2 着色器初始化失败' }
    }
    return { gl: r, error: '' }
  }

  private dispose() {
    const gl = this.gl
    if (this.program) gl.deleteProgram(this.program)
    if (this.buffer) gl.deleteBuffer(this.buffer)
    if (this.tex) gl.deleteProgram(this.tex.program)
    if (this.texBuffer) gl.deleteBuffer(this.texBuffer)
    if (this.cloud) gl.deleteProgram(this.cloud.program)
    if (this.cloudBuffer) gl.deleteBuffer(this.cloudBuffer)
    if (this.terrainBuffer) gl.deleteBuffer(this.terrainBuffer)
    if (this.bgTexture) gl.deleteTexture(this.bgTexture)
    if (this.bgFbo) gl.deleteFramebuffer(this.bgFbo)
    if (this.ribbon) gl.deleteProgram(this.ribbon.program)
    if (this.combTracer) gl.deleteBuffer(this.combTracer)
    if (this.combTrail) gl.deleteBuffer(this.combTrail)
    if (this.combHead) gl.deleteBuffer(this.combHead)
    if (this.ribbonInst) gl.deleteBuffer(this.ribbonInst)
    if (this.tracerTex) gl.deleteTexture(this.tracerTex)
    if (this.trailTex) gl.deleteTexture(this.trailTex)
    for (const v of [
      this.vaoBatch, this.vaoTerrain, this.vaoTex, this.vaoCloud,
      this.vaoRibbonTracer, this.vaoRibbonTrail, this.vaoRibbonHead,
    ]) {
      if (v) gl.deleteVertexArray(v)
    }
    this.program = null
    this.buffer = null
    this.tex = null
    this.texBuffer = null
    this.cloud = null
    this.cloudBuffer = null
    this.terrainBuffer = null
    this.bgTexture = null
    this.bgFbo = null
    this.ribbon = null
    this.combTracer = null
    this.combTrail = null
    this.combHead = null
    this.ribbonInst = null
    this.tracerTex = null
    this.trailTex = null
    this.vaoBatch = null
    this.vaoTerrain = null
    this.vaoTex = null
    this.vaoCloud = null
    this.vaoRibbonTracer = null
    this.vaoRibbonTrail = null
    this.vaoRibbonHead = null
    this.uploadedBytes = 0
  }

  // 销毁路径专用：dispose 之外还要摘监听 + 强制释放上下文。
  // 监听不能并入 dispose——init（context-restore 重建）也调 dispose，摘了监听自愈链就断了
  destroy() {
    this.dispose()
    this.canvas.removeEventListener('webglcontextlost', this.onLost)
    this.canvas.removeEventListener('webglcontextrestored', this.onRestored)
    this.gl.getExtension('WEBGL_lose_context')?.loseContext()
  }

  private init(): boolean {
    const gl = this.gl
    this.dispose()
    const vs = this.compile(gl.VERTEX_SHADER, VS)
    const fs = this.compile(gl.FRAGMENT_SHADER, FS)
    const tvs = this.compile(gl.VERTEX_SHADER, TEX_VS)
    const tfs = this.compile(gl.FRAGMENT_SHADER, TEX_FS)
    const cvs = this.compile(gl.VERTEX_SHADER, CLOUD_VS)
    const cfs = this.compile(gl.FRAGMENT_SHADER, CLOUD_FS)
    if (!vs || !fs || !tvs || !tfs || !cvs || !cfs) {
      for (const s of [vs, fs, tvs, tfs, cvs, cfs]) {
        if (s) gl.deleteShader(s)
      }
      return false
    }
    const program = this.link(vs, fs)
    const tprogram = this.link(tvs, tfs)
    const cprogram = this.link(cvs, cfs)
    for (const s of [vs, fs, tvs, tfs, cvs, cfs]) gl.deleteShader(s)
    if (!program || !tprogram || !cprogram) {
      for (const p of [program, tprogram, cprogram]) {
        if (p) gl.deleteProgram(p)
      }
      return false
    }

    this.program = program
    this.aPos = gl.getAttribLocation(program, 'aPos')
    this.aColor = gl.getAttribLocation(program, 'aColor')
    this.uView = gl.getUniformLocation(program, 'uView')
    this.uReveal = gl.getUniformLocation(program, 'uReveal')
    this.buffer = gl.createBuffer()
    this.uploadedBytes = 0

    this.tex = {
      program: tprogram,
      aPos: gl.getAttribLocation(tprogram, 'aPos'),
      aUV: gl.getAttribLocation(tprogram, 'aUV'),
      uView: gl.getUniformLocation(tprogram, 'uView'),
      uTex: gl.getUniformLocation(tprogram, 'uTex'),
    }
    this.texBuffer = gl.createBuffer()

    this.cloud = {
      program: cprogram,
      aPos: gl.getAttribLocation(cprogram, 'aPos'),
      aData: gl.getAttribLocation(cprogram, 'aData'),
      uView: gl.getUniformLocation(cprogram, 'uView'),
      uTime: gl.getUniformLocation(cprogram, 'uTime'),
      uReveal: gl.getUniformLocation(cprogram, 'uReveal'),
    }
    this.cloudBuffer = gl.createBuffer()
    this.terrainBuffer = gl.createBuffer()

    if (!this.initRibbons(gl)) return false

    const buffer = this.buffer
    const terrainBuffer = this.terrainBuffer
    const texP = this.tex
    const texBuffer = this.texBuffer
    const cloudP = this.cloud
    const cloudBuffer = this.cloudBuffer
    const ribbon = this.ribbon
    const combTracer = this.combTracer
    const combTrail = this.combTrail
    const combHead = this.combHead
    const ribbonInst = this.ribbonInst
    if (
      !buffer || !terrainBuffer || !texP || !texBuffer || !cloudP || !cloudBuffer ||
      !ribbon || !combTracer || !combTrail || !combHead || !ribbonInst
    ) return false
    // 属性态（含实例 divisor）逐程序+缓冲组合录进 VAO；ARRAY_BUFFER 绑定不属 VAO 状态，
    // 各绘制入口每帧 bufferData 前仍须显式 bindBuffer
    this.vaoBatch = this.makeVao(gl, () => {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
      gl.enableVertexAttribArray(this.aPos)
      gl.enableVertexAttribArray(this.aColor)
      gl.vertexAttribPointer(this.aPos, 2, gl.FLOAT, false, VERTEX_STRIDE * 4, 0)
      gl.vertexAttribPointer(this.aColor, 4, gl.FLOAT, false, VERTEX_STRIDE * 4, 8)
    })
    this.vaoTerrain = this.makeVao(gl, () => {
      gl.bindBuffer(gl.ARRAY_BUFFER, terrainBuffer)
      gl.enableVertexAttribArray(this.aPos)
      gl.enableVertexAttribArray(this.aColor)
      gl.vertexAttribPointer(this.aPos, 2, gl.FLOAT, false, VERTEX_STRIDE * 4, 0)
      gl.vertexAttribPointer(this.aColor, 4, gl.FLOAT, false, VERTEX_STRIDE * 4, 8)
    })
    this.vaoTex = this.makeVao(gl, () => {
      gl.bindBuffer(gl.ARRAY_BUFFER, texBuffer)
      gl.enableVertexAttribArray(texP.aPos)
      gl.enableVertexAttribArray(texP.aUV)
      gl.vertexAttribPointer(texP.aPos, 2, gl.FLOAT, false, 16, 0)
      gl.vertexAttribPointer(texP.aUV, 2, gl.FLOAT, false, 16, 8)
    })
    this.vaoCloud = this.makeVao(gl, () => {
      gl.bindBuffer(gl.ARRAY_BUFFER, cloudBuffer)
      gl.enableVertexAttribArray(cloudP.aPos)
      gl.enableVertexAttribArray(cloudP.aData)
      gl.vertexAttribPointer(cloudP.aPos, 2, gl.FLOAT, false, 24, 0)
      gl.vertexAttribPointer(cloudP.aData, 4, gl.FLOAT, false, 24, 8)
    })
    // 三个 ribbon VAO 共享 ribbonInst 实例缓冲：bufferData 一次三处生效
    const ribbonVao = (comb: WebGLBuffer) => this.makeVao(gl, () => {
      gl.bindBuffer(gl.ARRAY_BUFFER, comb)
      gl.enableVertexAttribArray(ribbon.aComb)
      gl.vertexAttribPointer(ribbon.aComb, 2, gl.FLOAT, false, 8, 0)
      gl.bindBuffer(gl.ARRAY_BUFFER, ribbonInst)
      gl.enableVertexAttribArray(ribbon.aInst0)
      gl.enableVertexAttribArray(ribbon.aInst1)
      gl.vertexAttribDivisor(ribbon.aInst0, 1)
      gl.vertexAttribDivisor(ribbon.aInst1, 1)
      gl.vertexAttribPointer(ribbon.aInst0, 4, gl.FLOAT, false, 32, 0)
      gl.vertexAttribPointer(ribbon.aInst1, 4, gl.FLOAT, false, 32, 16)
    })
    this.vaoRibbonTracer = ribbonVao(combTracer)
    this.vaoRibbonTrail = ribbonVao(combTrail)
    this.vaoRibbonHead = ribbonVao(combHead)
    if (
      !this.vaoBatch || !this.vaoTerrain || !this.vaoTex || !this.vaoCloud ||
      !this.vaoRibbonTracer || !this.vaoRibbonTrail || !this.vaoRibbonHead
    ) return false

    gl.disable(gl.DEPTH_TEST)
    gl.disable(gl.BLEND)
    return true
  }

  private makeVao(gl: WebGL2RenderingContext, setup: () => void): WebGLVertexArrayObject | null {
    const vao = gl.createVertexArray()
    if (!vao) return null
    gl.bindVertexArray(vao)
    setup()
    gl.bindVertexArray(null)
    return vao
  }

  // ribbon 资源（致命：任一环节缺失 → 初始化失败 → 明示屏）。属性位钉死 0/1/2，
  // divisor 录进各 comb 专属 VAO——实例态不再是全局污染源
  private initRibbons(gl: WebGL2RenderingContext): boolean {
    const rvs = this.compile(gl.VERTEX_SHADER, RIBBON_VS)
    const rfs = this.compile(gl.FRAGMENT_SHADER, RIBBON_FS)
    if (!rvs || !rfs) {
      if (rvs) gl.deleteShader(rvs)
      if (rfs) gl.deleteShader(rfs)
      return false
    }
    const program = gl.createProgram()
    if (program) {
      gl.bindAttribLocation(program, 0, 'aComb')
      gl.bindAttribLocation(program, 1, 'aInst0')
      gl.bindAttribLocation(program, 2, 'aInst1')
      gl.attachShader(program, rvs)
      gl.attachShader(program, rfs)
      gl.linkProgram(program)
    }
    gl.deleteShader(rvs)
    gl.deleteShader(rfs)
    if (!program || !gl.getProgramParameter(program, gl.LINK_STATUS)) {
      if (program) gl.deleteProgram(program)
      return false
    }
    this.ribbon = {
      program,
      aComb: gl.getAttribLocation(program, 'aComb'),
      aInst0: gl.getAttribLocation(program, 'aInst0'),
      aInst1: gl.getAttribLocation(program, 'aInst1'),
      uPts: gl.getUniformLocation(program, 'uPts'),
      uTexel: gl.getUniformLocation(program, 'uTexel'),
      uMode: gl.getUniformLocation(program, 'uMode'),
      uSize: gl.getUniformLocation(program, 'uSize'),
      uView: gl.getUniformLocation(program, 'uView'),
      uReveal: gl.getUniformLocation(program, 'uReveal'),
    }
    // comb：(t, side) 交替的三角带；头点 quad 角点复用同属性（head 模式下解释为角坐标）
    this.combTracer = gl.createBuffer()
    this.combTrail = gl.createBuffer()
    this.combHead = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, this.combTracer)
    gl.bufferData(gl.ARRAY_BUFFER, GlRenderer.ribbonComb(TRACER_RIBBON_SECTIONS), gl.STATIC_DRAW)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.combTrail)
    gl.bufferData(gl.ARRAY_BUFFER, GlRenderer.ribbonComb(TRAIL_RIBBON_SECTIONS), gl.STATIC_DRAW)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.combHead)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
    this.ribbonInst = gl.createBuffer()
    // 点纹理：texStorage2D 不可变分配；CLAMP_TO_EDGE + NEAREST + 无 mipmap，容量一次定死每帧 sub 覆写
    this.tracerTex = GlRenderer.allocPtsTex(gl, TRACER_TEX_COLS, TRACER_TEX_ROWS)
    this.trailTex = GlRenderer.allocPtsTex(gl, TRAIL_TEX_COLS, 1)
    return true
  }

  private static ribbonComb(sections: number): Float32Array {
    const a = new Float32Array(sections * 4)
    for (let i = 0; i < sections; i++) {
      const t = i / (sections - 1)
      a[i * 4] = t
      a[i * 4 + 1] = -1
      a[i * 4 + 2] = t
      a[i * 4 + 3] = 1
    }
    return a
  }

  private static allocPtsTex(gl: WebGL2RenderingContext, w: number, h: number): WebGLTexture | null {
    const tex = gl.createTexture()
    if (!tex) return null
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
    gl.bindTexture(gl.TEXTURE_2D, null)
    return tex
  }

  private link(vs: WebGLShader, fs: WebGLShader): WebGLProgram | null {
    const gl = this.gl
    const program = gl.createProgram()
    if (!program) return null
    gl.attachShader(program, vs)
    gl.attachShader(program, fs)
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.error('WebGL 着色器链接失败：' + gl.getProgramInfoLog(program))
      gl.deleteProgram(program)
      return null
    }
    return program
  }

  private compile(type: number, source: string): WebGLShader | null {
    const gl = this.gl
    const shader = gl.createShader(type)
    if (!shader) return null
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      console.error('WebGL 着色器编译失败：' + gl.getShaderInfoLog(shader))
      gl.deleteShader(shader)
      return null
    }
    return shader
  }

  resizeBg(): boolean {
    const gl = this.gl
    if (!this.tex || !this.texBuffer) return false
    const w = Math.max(1, this.canvas.width)
    const h = Math.max(1, this.canvas.height)
    if (this.bgTexture) gl.deleteTexture(this.bgTexture)
    if (this.bgFbo) gl.deleteFramebuffer(this.bgFbo)
    this.bgTexture = null
    this.bgFbo = null
    const tex = gl.createTexture()
    if (!tex) return false
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    const fbo = gl.createFramebuffer()
    if (!fbo) {
      gl.bindTexture(gl.TEXTURE_2D, null)
      gl.deleteTexture(tex)
      return false
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.bindTexture(gl.TEXTURE_2D, null)
    this.bgTexture = tex
    this.bgFbo = fbo
    return true
  }

  // 清屏底色：与 .game 容器 CSS 背景一致（缓冲未初始化/无背景纹理时兜底）
  private clearScreen() {
    this.gl.clearColor(0.992, 0.969, 0.925, 1)
    this.gl.clear(this.gl.COLOR_BUFFER_BIT)
  }

  // 顶点批上传→绘制尾段（bakeBg 与 draw 共用；成员方法零闭包，每帧调用 JIT 内联）
  drawBatch(batch: MeshBatch, viewL: number, viewT: number, viewR: number, viewB: number, reveal: number) {
    // 与其余 GL 入口同款守卫：restore 重建失败（lost 复位但 program/buffer 为 null）时不碰失效对象，
    // 避免每帧向 null program 发 drawArrays（D9 恢复失败纪律）
    if (this.lost || !this.program || !this.buffer || !this.vaoBatch || batch.count === 0) return
    const gl = this.gl
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer)
    const bytes = batch.count * VERTEX_STRIDE * 4
    if (bytes > this.uploadedBytes) {
      // size 版本分配（零传输）：只声明容量，数据由下方统一 bufferSubData 写入；
      // 扩容时缓冲内容未定义，但每帧全量重写 [0, count*stride)，无丢失
      gl.bufferData(gl.ARRAY_BUFFER, bytes, gl.DYNAMIC_DRAW)
      this.uploadedBytes = bytes
    }
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, batch.data.subarray(0, batch.count * VERTEX_STRIDE))
    gl.useProgram(this.program)
    gl.uniform4f(this.uView, viewL, viewT, viewR - viewL, viewB - viewT)
    gl.uniform1f(this.uReveal, reveal)
    gl.bindVertexArray(this.vaoBatch)
    gl.drawArrays(gl.TRIANGLES, 0, batch.count)
  }

  bakeBg(batch: MeshBatch, viewL: number, viewT: number, viewR: number, viewB: number): boolean {
    const gl = this.gl
    if (this.lost || !this.program || !this.buffer) return false
    if (batch.count === 0) return false
    if (!this.bgFbo || !this.bgTexture) {
      if (!this.resizeBg()) return false
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.bgFbo)
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      this.resizeBg()
      return false
    }
    gl.viewport(0, 0, this.canvas.width, this.canvas.height)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
    this.clearScreen()
    this.drawBatch(batch, viewL, viewT, viewR, viewB, 1)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    return true
  }

  // 地形静态几何：每关/视域变化上传一次（STATIC_DRAW），每帧仅 drawArrays 零上传
  uploadTerrain(data: Float32Array, count: number) {
    if (this.lost || !this.terrainBuffer || count === 0) return
    const gl = this.gl
    gl.bindBuffer(gl.ARRAY_BUFFER, this.terrainBuffer)
    gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, count * VERTEX_STRIDE), gl.STATIC_DRAW)
  }

  // 主程序（aPos+aColor）单独画地形：夹在云与动态批之间（云被山体遮挡的遮挡契约不变）
  drawTerrain(count: number, viewL: number, viewT: number, viewR: number, viewB: number, reveal: number) {
    if (this.lost || !this.program || !this.vaoTerrain || count === 0) return
    const gl = this.gl
    gl.useProgram(this.program)
    gl.uniform4f(this.uView, viewL, viewT, viewR - viewL, viewB - viewT)
    gl.uniform1f(this.uReveal, reveal)
    gl.bindVertexArray(this.vaoTerrain)
    gl.drawArrays(gl.TRIANGLES, 0, count)
  }

  // 帧底：viewport + 背景 blit（或清屏）+ 幂等开混合。ribbon 与批绘制都依赖此后的 blend 态
  beginFrame(viewL: number, viewT: number, viewR: number, viewB: number) {
    if (this.lost) return
    const gl = this.gl
    gl.viewport(0, 0, this.canvas.width, this.canvas.height)

    if (this.tex && this.texBuffer && this.vaoTex && this.bgTexture) {
      gl.disable(gl.BLEND)
      const q = this.quadData
      q[0] = viewL; q[1] = viewT; q[2] = 0; q[3] = 1
      q[4] = viewR; q[5] = viewT; q[6] = 1; q[7] = 1
      q[8] = viewL; q[9] = viewB; q[10] = 0; q[11] = 0
      q[12] = viewR; q[13] = viewT; q[14] = 1; q[15] = 1
      q[16] = viewR; q[17] = viewB; q[18] = 1; q[19] = 0
      q[20] = viewL; q[21] = viewB; q[22] = 0; q[23] = 0
      gl.bindBuffer(gl.ARRAY_BUFFER, this.texBuffer)
      gl.bufferData(gl.ARRAY_BUFFER, q, gl.STREAM_DRAW)
      gl.useProgram(this.tex!.program)
      gl.uniform4f(this.tex!.uView, viewL, viewT, viewR - viewL, viewB - viewT)
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, this.bgTexture)
      gl.uniform1i(this.tex!.uTex, 0)
      gl.bindVertexArray(this.vaoTex)
      gl.drawArrays(gl.TRIANGLES, 0, 6)
    } else {
      this.clearScreen()
    }
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
  }

  // 两趟：不透明背景先画（平铺 GPU 全屏混合开销大）；blend 由 beginFrame 幂等重设——resize 会重置上下文状态
  draw(batch: MeshBatch, viewL: number, viewT: number, viewR: number, viewB: number, reveal: number) {
    if (this.lost || !this.program || !this.buffer) return
    this.beginFrame(viewL, viewT, viewR, viewB)
    if (batch.count > 0) {
      this.drawBatch(batch, viewL, viewT, viewR, viewB, reveal)
    }
  }

  // 云趟：夹在主批两半之间（遮挡契约：云遮粒子/日芒、被地形遮）；data = pos2+uv2+alpha+seed ×6 顶点/云
  drawClouds(
    data: Float32Array, verts: number,
    viewL: number, viewT: number, viewR: number, viewB: number,
    time: number, reveal: number,
  ) {
    if (this.lost || !this.cloud || !this.cloudBuffer || !this.vaoCloud || verts === 0) return
    const gl = this.gl
    gl.bindBuffer(gl.ARRAY_BUFFER, this.cloudBuffer)
    gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, verts * 6), gl.STREAM_DRAW)
    gl.useProgram(this.cloud.program)
    gl.uniform4f(this.cloud.uView, viewL, viewT, viewR - viewL, viewB - viewT)
    gl.uniform1f(this.cloud.uTime, time)
    gl.uniform1f(this.cloud.uReveal, reveal)
    gl.bindVertexArray(this.vaoCloud)
    gl.drawArrays(gl.TRIANGLES, 0, verts)
  }

  // 示踪点纹理 + 实例属性上传（每帧一次）；rows = 可见粒子数
  updateTracerRibbons(tex: Uint8Array, inst: Float32Array, rows: number) {
    if (this.lost || !this.tracerTex || !this.ribbonInst || rows === 0) {
      this.tracerRows = 0
      return
    }
    const gl = this.gl
    gl.bindTexture(gl.TEXTURE_2D, this.tracerTex)
    // 只上传可见行（rows≪TRACER_TEX_ROWS 常态），传输量随实际粒子数缩放
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, TRACER_TEX_COLS, rows, gl.RGBA, gl.UNSIGNED_BYTE, tex.subarray(0, rows * TRACER_ROW_BYTES))
    gl.bindTexture(gl.TEXTURE_2D, null)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.ribbonInst)
    gl.bufferData(gl.ARRAY_BUFFER, inst.subarray(0, rows * 8), gl.DYNAMIC_DRAW)
    this.tracerRows = rows
  }

  // 飞机拖尾点纹理上传（单行，每帧一次）
  updateTrailRibbon(tex: Uint8Array, inst: Float32Array) {
    if (this.lost || !this.trailTex || !this.ribbonInst) return
    const gl = this.gl
    gl.bindTexture(gl.TEXTURE_2D, this.trailTex)
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, TRAIL_TEX_COLS, 1, gl.RGBA, gl.UNSIGNED_BYTE, tex)
    gl.bindTexture(gl.TEXTURE_2D, null)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.ribbonInst)
    gl.bufferData(gl.ARRAY_BUFFER, inst.subarray(0, 8), gl.DYNAMIC_DRAW)
  }

  drawTracerLines(
    viewL: number, viewT: number, viewR: number, viewB: number,
    reveal: number, width: number, taper: number,
  ) {
    if (!this.tracerTex || this.tracerRows === 0) return
    this.drawRibbon(
      this.vaoRibbonTracer, TRACER_RIBBON_SECTIONS * 2, this.tracerTex, TRACER_TEX_COLS, TRACER_TEX_ROWS,
      this.tracerRows, 0, width, taper, 0, viewL, viewT, viewR, viewB, reveal,
    )
  }

  drawTracerHeads(
    viewL: number, viewT: number, viewR: number, viewB: number,
    reveal: number, headR: number,
  ) {
    if (!this.tracerTex || this.tracerRows === 0) return
    this.drawRibbon(
      this.vaoRibbonHead, 4, this.tracerTex, TRACER_TEX_COLS, TRACER_TEX_ROWS,
      this.tracerRows, 1, 0, 0, headR, viewL, viewT, viewR, viewB, reveal,
    )
  }

  drawTrailLine(
    viewL: number, viewT: number, viewR: number, viewB: number,
    reveal: number, width: number, taper: number,
  ) {
    if (!this.trailTex) return
    this.drawRibbon(
      this.vaoRibbonTrail, TRAIL_RIBBON_SECTIONS * 2, this.trailTex, TRAIL_TEX_COLS, 1,
      1, 0, width, taper, 0, viewL, viewT, viewR, viewB, reveal,
    )
  }

  // 通用实例化 ribbon 绘制：VAO 携带 comb + 实例属性态（divisor 含内），绘后解绑防污染后续绘制路径
  private drawRibbon(
    vao: WebGLVertexArrayObject | null, verts: number, tex: WebGLTexture, texW: number, texH: number,
    instances: number, mode: number, width: number, taper: number, headR: number,
    viewL: number, viewT: number, viewR: number, viewB: number, reveal: number,
  ) {
    if (this.lost || !this.ribbon || !vao || instances === 0) return
    const gl = this.gl
    const rb = this.ribbon
    gl.useProgram(rb.program)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.uniform1i(rb.uPts, 0)
    gl.uniform2f(rb.uTexel, 1 / texW, 1 / texH)
    gl.uniform2f(rb.uMode, mode, taper)
    gl.uniform2f(rb.uSize, width, headR)
    gl.uniform4f(rb.uView, viewL, viewT, viewR - viewL, viewB - viewT)
    gl.uniform1f(rb.uReveal, reveal)
    gl.bindVertexArray(vao)
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, verts, instances)
    gl.bindVertexArray(null)
  }
}
