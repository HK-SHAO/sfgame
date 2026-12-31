// 后期：HDR + MSAA 主靶 → 双滤波泛光 → 合成（热浪折射、调色、暗角、抖动、sRGB、换景溶解）→ 上屏 + 液态玻璃
import {
  HalfFloatType,
  LinearFilter,
  Matrix4,
  Mesh,
  NoBlending,
  OrthographicCamera,
  PlaneGeometry,
  ShaderMaterial,
  UnsignedByteType,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  type IUniform,
  type PerspectiveCamera,
  type Scene,
  type WebGLRenderer,
} from 'three'
import { AIR_GLSL, air } from './air.ts'
import { Glass } from './glass.ts'

const LEVELS = 5
const QUAD = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }'

const target = (samples = 0, depth = false) =>
  new WebGLRenderTarget(1, 1, {
    type: HalfFloatType,
    minFilter: LinearFilter,
    magFilter: LinearFilter,
    depthBuffer: depth,
    resolveDepthBuffer: false,
    samples,
  })

const picture = () =>
  new WebGLRenderTarget(1, 1, {
    type: UnsignedByteType,
    minFilter: LinearFilter,
    magFilter: LinearFilter,
    depthBuffer: false,
  })

const pass = (uniforms: Record<string, IUniform>, fragmentShader: string) =>
  new ShaderMaterial({
    uniforms,
    vertexShader: QUAD,
    fragmentShader,
    depthTest: false,
    depthWrite: false,
    blending: NoBlending,
  })

export class Post {
  private main = target(4, true)
  private mips = Array.from({ length: LEVELS }, () => target())
  private ups = Array.from({ length: LEVELS - 1 }, () => target())
  private cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private quad = new Mesh(new PlaneGeometry(2, 2))
  private uTex = { value: null } as IUniform
  private uTexel = { value: new Vector2() }
  private uAdd = { value: null } as IUniform
  private down = pass(
    { uTex: this.uTex, uTexel: this.uTexel, uFirst: { value: 0 } },
    /* glsl */ `
varying vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uTexel;
uniform float uFirst;
vec3 tap(vec2 o) {
  vec3 c = min(texture2D(uTex, vUv + o * uTexel).rgb, vec3(12.0));
  if (uFirst < 0.5) return c;
  float l = max(c.r, max(c.g, c.b));
  return c * smoothstep(0.92, 1.7, l);
}
void main() {
  gl_FragColor = vec4((tap(vec2(0.0)) * 4.0 + tap(vec2(1.0)) + tap(vec2(-1.0)) + tap(vec2(1.0, -1.0)) + tap(vec2(-1.0, 1.0))) / 8.0, 1.0);
}`,
  )
  private up = pass(
    { uTex: this.uTex, uTexel: this.uTexel, uAdd: this.uAdd },
    /* glsl */ `
varying vec2 vUv;
uniform sampler2D uTex, uAdd;
uniform vec2 uTexel;
void main() {
  vec3 c = vec3(0.0);
  vec2 h = uTexel;
  c += texture2D(uTex, vUv + vec2(-2.0, 0.0) * h).rgb + texture2D(uTex, vUv + vec2(2.0, 0.0) * h).rgb;
  c += texture2D(uTex, vUv + vec2(0.0, 2.0) * h).rgb + texture2D(uTex, vUv + vec2(0.0, -2.0) * h).rgb;
  c += (texture2D(uTex, vUv + h).rgb + texture2D(uTex, vUv - h).rgb + texture2D(uTex, vUv + vec2(h.x, -h.y)).rgb + texture2D(uTex, vUv + vec2(-h.x, h.y)).rgb) * 2.0;
  gl_FragColor = vec4(c / 12.0 + texture2D(uAdd, vUv).rgb, 1.0);
}`,
  )
  private uBloom = { value: 0.6 }
  private uInv = { value: new Matrix4() }
  private uEye = { value: new Vector3() }
  private uHazeAmp = { value: 1 }
  private uRes = { value: new Vector2() }
  private uFlash = { value: 0 }
  private uPrev = { value: null } as IUniform
  private uWipe = { value: 1 }
  private uPlain = { value: 0 }
  private now = picture()
  private prev = picture()
  readonly glass = new Glass(pass)
  private uDim = { value: 0 }
  private copy = pass(
    { uTex: this.uTex, uDim: this.uDim },
    'varying vec2 vUv; uniform sampler2D uTex; uniform float uDim; void main() { gl_FragColor = vec4(texture2D(uTex, vUv).rgb * (1.0 - 0.42 * uDim), 1.0); }',
  )
  private final = pass(
    {
      ...air,
      uTex: this.uTex,
      uAdd: this.uAdd,
      uBloom: this.uBloom,
      uInv: this.uInv,
      uEye: this.uEye,
      uHazeAmp: this.uHazeAmp,
      uRes: this.uRes,
      uFlash: this.uFlash,
      uPrev: this.uPrev,
      uWipe: this.uWipe,
      uPlain: this.uPlain,
    },
    /* glsl */ `
${AIR_GLSL}
varying vec2 vUv;
uniform sampler2D uTex, uAdd, uPrev;
uniform float uBloom, uHazeAmp, uFlash, uWipe, uPlain;
uniform mat4 uInv;
uniform vec3 uEye;
uniform vec2 uRes;
void main() {
  // 屏幕点反投影到玩法平面 z=0，按当地温度折射
  vec4 q = uInv * vec4(vUv * 2.0 - 1.0, 0.5, 1.0);
  vec3 ray = q.xyz / q.w - uEye;
  vec2 w = uEye.xy - ray.xy * (uEye.z / ray.z);
  float t = max(airAt(w).z, 0.0);
  float amp = smoothstep(0.2, 3.5, t) * uHazeAmp;
  vec2 uv = vUv;
  if (amp > 0.001) {
    vec2 k = vec2(w.x * 1.5, w.y * 1.1 - uTime * 3.2);
    uv += (vec2(vnoise(k), vnoise(k + 31.7)) - 0.5) * amp * 0.0065;
  }
  vec3 c = texture2D(uTex, uv).rgb;
  c += texture2D(uAdd, uv).rgb * uBloom;
  c *= 1.0 + uFlash;
  vec2 v = (vUv - 0.5) * vec2(1.0, 0.85);
  c *= 1.0 - dot(v, v) * 0.42;
  // 肩部压缩：0.75 以下保真，高光柔和收敛到 1
  vec3 over = max(c - 0.75, 0.0);
  c = min(c, vec3(0.75)) + 0.25 * (1.0 - exp(-over / 0.25));
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = max(mix(vec3(l), c, 1.1), 0.0);
  c = mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  // 换景：旧画面沿风向被吹散，前沿微微折光
  if (uWipe < 1.0) {
    float n = vnoise(vUv * vec2(uRes.x / uRes.y, 1.0) * 3.2) * 0.6 + vnoise(vUv * vec2(uRes.x / uRes.y, 1.0) * 9.0) * 0.25;
    float front = uWipe * 2.3 - (vUv.x * 0.75 + n * 0.75);
    float k = mix(smoothstep(0.0, 0.55, front), uWipe, uPlain);
    float edge = k * (1.0 - k) * 4.0 * (1.0 - uPlain);
    vec3 old = texture2D(uPrev, vUv - vec2(edge * 0.018 + k * 0.02 * (1.0 - uPlain), 0.0)).rgb;
    c = mix(old, c, k) + edge * 0.05;
  }
  c += (hash21(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) / 160.0;
  gl_FragColor = vec4(c, 1.0);
}`,
  )
  private bloom = true

  constructor() {
    this.quad.frustumCulled = false
  }

  private sampleCounts: number[] = []
  private hdr = true

  detect(renderer: WebGLRenderer) {
    const gl = renderer.getContext() as WebGL2RenderingContext
    this.hdr = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'))
    if (!this.hdr) {
      this.glass.useBytes()
      for (const rt of [this.main, ...this.mips, ...this.ups]) rt.texture.type = UnsignedByteType
    }
    // 支持半浮点渲染不等于支持半浮点多重采样。颜色和深度必须选择同一档。
    const counts = (format: number): number[] =>
      Array.from(gl.getInternalformatParameter(gl.RENDERBUFFER, format, gl.SAMPLES) ?? [])
    const depth = counts(gl.DEPTH_COMPONENT24)
    this.sampleCounts = counts(this.hdr ? gl.RGBA16F : gl.RGBA8).filter((n) => depth.includes(n))
  }

  configure(samples: number, bloom: boolean) {
    samples = Math.max(0, ...this.sampleCounts.filter((n) => n <= samples))
    this.bloom = bloom
    if (this.main.samples === samples) return
    this.main.dispose()
    const { width, height } = this.main
    this.main = target(samples, true)
    if (!this.hdr) this.main.texture.type = UnsignedByteType
    this.main.setSize(width, height)
  }

  resize(cssW: number, cssH: number, dpr: number) {
    const w = Math.round(cssW * dpr)
    const h = Math.round(cssH * dpr)
    this.glass.resize(cssW, cssH, dpr)
    // 只换当前画面：旧画面按 uv 取样，尺寸不同也能继续溶解
    this.now.setSize(w, h)
    this.main.setSize(w, h)
    this.uRes.value.set(w, h)
    for (const chain of [this.mips, this.ups]) {
      chain.forEach((m, i) => m.setSize(Math.max(1, w >> (i + 1)), Math.max(1, h >> (i + 1))))
    }
  }

  // 留住当前画面，新画面从它之上溶解出来。plain = 原地淡变（画质换档），否则沿风向吹散（换景）
  freeze(plain: boolean) {
    ;[this.now, this.prev] = [this.prev, this.now]
    this.now.setSize(this.prev.width, this.prev.height)
    this.uWipe.value = 0
    this.uPlain.value = plain ? 1 : 0
  }

  set dim(k: number) {
    this.uDim.value = k
  }

  set wipe(k: number) {
    this.uWipe.value = k
  }

  render(r: WebGLRenderer, scene: Scene, cam: PerspectiveCamera, strength: number, haze: number, flash: number) {
    r.setRenderTarget(this.main)
    r.render(scene, cam)
    let src = this.main
    if (this.bloom) {
      this.mips.forEach((m, i) => {
        this.down.uniforms.uFirst.value = i === 0 ? 1 : 0
        this.blit(r, this.down, src, m)
        src = m
      })
      for (let i = LEVELS - 1; i > 0; i--) {
        this.uAdd.value = this.mips[i - 1].texture
        this.blit(r, this.up, src, this.ups[i - 1])
        src = this.ups[i - 1]
      }
    }
    this.uAdd.value = src.texture
    this.uBloom.value = this.bloom ? strength : 0
    this.uInv.value.multiplyMatrices(cam.matrixWorld, cam.projectionMatrixInverse)
    this.uEye.value.copy(cam.position)
    this.uHazeAmp.value = haze
    this.uFlash.value = flash
    this.uPrev.value = this.prev.texture
    this.blit(r, this.final, this.main, this.now)
    // 先做离屏模糊，再连续画底图与玻璃，避免分块 GPU 把屏幕写回再读入。
    if (this.glass.active) {
      this.glass.frost(this.now.texture, (m, dst) => {
        this.quad.material = m
        r.setRenderTarget(dst)
        r.render(this.quad, this.cam)
      })
    }
    this.blit(r, this.copy, this.now, null)
    if (!this.glass.active) return
    r.autoClear = false
    r.render(this.glass.mesh, this.cam)
    r.autoClear = true
  }

  private blit(r: WebGLRenderer, m: ShaderMaterial, src: WebGLRenderTarget, dst: WebGLRenderTarget | null) {
    this.uTex.value = src.texture
    this.uTexel.value.set(1 / src.width, 1 / src.height)
    this.quad.material = m
    r.setRenderTarget(dst)
    r.render(this.quad, this.cam)
  }

  dispose() {
    for (const t of [this.main, this.now, this.prev, ...this.mips, ...this.ups]) t.dispose()
    for (const m of [this.down, this.up, this.final, this.copy]) m.dispose()
    this.glass.dispose()
    this.quad.geometry.dispose()
  }
}
