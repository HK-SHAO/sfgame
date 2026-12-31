// 液态玻璃：界面面板直接折射游戏画面。光学模型移植自
//   bilalgursen/liquid-glass（MIT © 2026 Bilal Abdullah Gürşen）的 hybrid 材质，
//   其 frosted 面与圆角过渡源自 unzoid/liquid-glass（MIT © 2026 Glass HQ, unzoid, ktiays）。
// 完整许可见 public/licenses.txt。原版逐块读 DOM 快照并做 32 次采样；这里画面本就在显存，
// 全屏共用一张预模糊图，每像素只取数次
import {
  CustomBlending,
  DoubleSide,
  DynamicDrawUsage,
  HalfFloatType,
  UnsignedByteType,
  InstancedBufferGeometry,
  InstancedInterleavedBuffer,
  InterleavedBufferAttribute,
  LinearFilter,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PlaneGeometry,
  ShaderMaterial,
  Vector2,
  WebGLRenderTarget,
  type Texture,
} from 'three'
import { PANE_FLOATS, PANE_MAX, type GlassSheet } from '../core/glass.ts'

// 标准差 10 CSS 像素即 2.5 纹素，线性过滤将相邻高斯权重合成一次采样。
const FROST_DIV = 4
const GAMMA = '1.4'

const VERTEX = /* glsl */ `
attribute vec4 aBox, aForm, aDye, aSpot;
uniform vec2 uView;
varying vec2 vAt;
varying vec4 vBox, vForm, vDye, vSpot;
void main() {
  vBox = aBox; vForm = aForm; vDye = aDye; vSpot = aSpot;
  vAt = aBox.xy + position.xy * (aBox.zw + 44.0);
  vec2 p = vAt / uView * 2.0 - 1.0;
  gl_Position = vec4(p.x, -p.y, 0.0, 1.0);
}`

const FRAGMENT = /* glsl */ `
varying vec2 vAt;
varying vec4 vBox, vForm, vDye, vSpot;
uniform sampler2D uSharp, uFrost;
uniform vec2 uView, uAim;
uniform float uPx, uDark, uVeil;

vec2 uvOf(vec2 p) { vec2 q = clamp(p / uView, 0.001, 0.999); return vec2(q.x, 1.0 - q.y); }
vec3 frostAt(vec2 p) { return pow(texture2D(uFrost, uvOf(p)).rgb, vec3(1.0 / ${GAMMA})); }
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }

// 平滑度 0.8125 的超椭圆角：弧线缓入直边，曲率连续
vec2 turn(float s, float psi) {
  float from = 1.5707963 - 0.7853982 * s;
  if (s < 1e-3 || psi <= from) return vec2(1.0, 0.0);
  float span = 1.5707963 + atan(s) - from;
  float root = sqrt(1.0 + s * s);
  float m1 = s * root * span;
  float k1 = s * s * (-0.76417 + s * (0.00658 + s * (1.63745 - 0.77474 * s)));
  float k2 = s * s * (0.29963 + s * (-0.15395 + s * (0.60184 + 0.57503 * s)));
  float u = clamp((psi - from) / span, 0.0, 1.0);
  float v = 1.0 - u;
  float bump = u * u * v * v;
  float bumps = 2.0 * u * v * v - 2.0 * u * u * v;
  float at = 1.0 + u * u * ((3.0 - 2.0 * u) * (root - 1.0) + (u - 1.0) * m1) + k1 * bump + k2 * bump * u;
  float slope = u * (6.0 * v * (root - 1.0) + (3.0 * u - 2.0) * m1) + k1 * bumps + k2 * (bumps * u + bump);
  return vec2(at, slope / span);
}
float body(vec2 p) {
  vec2 b = vBox.zw;
  float r = min(vForm.x, min(b.x, b.y));
  vec2 q = abs(p) - b + r;
  float edge = max(q.x, q.y) - r;
  if (r < 1e-3) return edge;
  vec2 s = clamp(b / r - 1.0, 0.0, 0.8125);
  float span = length(q);
  if (span < 1e-4 || q.y < -s.y * q.x || q.x < -s.x * q.y) return edge;
  float phi = atan(q.y, q.x);
  bool top = phi > 0.7853982;
  vec2 t = turn(top ? s.x : s.y, top ? phi : 1.5707963 - phi);
  float slope = t.y / t.x;
  return max((span - r * t.x) * inversesqrt(1.0 + slope * slope), edge);
}
float profile(float within, float band) {
  float t = clamp(within / max(band, 1e-4), 0.0, 1.0);
  return 1.0 - sqrt(t * (2.0 - t));
}
float cover(float d) { return 1.0 - smoothstep(-0.8 * uPx, 0.8 * uPx, d); }
float line(float d, float w) {
  float l = 7.0 * (cover(d - w * 0.173) + cover(d - w * 0.827)) + 16.0 * cover(d - w * 0.5);
  return max(l / 30.0 - cover(d), 0.0);
}
float gauss(float x) {
  float a = abs(x) * 0.70710678;
  float t = 1.0 + a * (0.278393 + a * (0.230389 + a * (0.000972 + a * 0.078108)));
  float t2 = t * t;
  return 0.5 * (1.0 + sign(x) * (1.0 - 1.0 / (t2 * t2)));
}

void main() {
  vec2 p = vAt - vBox.xy;
  float d = body(p);
  if (d > 40.0) discard;
  float inside = cover(d);
  vec2 n = vec2(0.0);
  if (d > -20.0 && d < 2.5) n = normalize(vec2(body(p + vec2(0.5, 0.0)) - body(p - vec2(0.5, 0.0)), body(p + vec2(0.0, 0.5)) - body(p - vec2(0.0, 0.5))) + 1e-6);

  float panel = clamp((min(vBox.z, vBox.w) * 2.0 - 64.0) / 96.0, 0.0, 1.0);
  float shade = 0.0;
  if (inside < 1.0) {
    float lift = vForm.w;
    float sigma = mix(mix(3.0, 12.0, panel), 20.0, lift);
    shade = (mix(0.10, 0.12, panel) + 0.06 * lift + 0.08 * uDark) * (1.0 - gauss(body(p - vec2(0.0, mix(4.0, 8.0, panel))) / sigma));
    if (d < 2.5) {
      float page = max(luma(texture2D(uSharp, uvOf(vAt)).rgb), 0.35);
      shade += (1.0 - shade) * line(d, 0.85) * min(0.38 * mix(0.3, 1.0, 1.0 - abs(n.y)) / page, 0.9);
    }
    if (inside <= 0.0) { gl_FragColor = vec4(0.0, 0.0, 0.0, shade * vForm.y); return; }
  }

  float within = max(-d, 0.0);
  float halfMin = min(vBox.z, vBox.w);
  float band = min(20.0, halfMin * 0.5);
  float bend = profile(within, band);
  float pull = halfMin * min(1.0, 60.0 / halfMin) * bend;
  vec3 frost = frostAt(vAt - n * pull);
  // 近边缘处清透：锐利画面被大幅折入，并按波长分开
  float clear = smoothstep(0.02, 0.5, bend) * 0.5 * (1.0 - uVeil);
  if (clear > 0.0) {
    vec3 rim = vec3(
      texture2D(uSharp, uvOf(vAt - n * pull * 0.86)).r,
      texture2D(uSharp, uvOf(vAt - n * pull)).g,
      texture2D(uSharp, uvOf(vAt - n * pull * 1.14)).b);
    frost = mix(frost, rim, clear);
  }

  float l = luma(frost);
  float hi = max(max(frost.r, frost.g), frost.b);
  float chroma = hi - min(min(frost.r, frost.g), frost.b);
  float sat = mix(1.2, 1.3, uDark) * (1.0 - 0.38 * smoothstep(0.12, 0.72, chroma)) * mix(1.0, 0.58, panel * (1.0 - uDark));
  vec3 bright = vec3(0.502 + l * (0.55 - 0.06 * l)) + (frost - l) * sat;
  vec3 night = vec3(0.118 + l * (0.62 - 0.34 * l)) + (frost - l) * sat * 0.8;
  vec3 c = clamp(mix(bright, night, uDark), 0.0, 1.0);
  // 大面板承载正文：再向底色收一分，保证最坏背景下仍过对比度
  c = mix(c, mix(vec3(1.0), vec3(0.07, 0.08, 0.17), uDark), mix(mix(0.16, 0.24, uDark), mix(0.34, 0.56, uDark), panel) + uVeil * 0.6);
  c = mix(c, clamp(vDye.rgb * (0.82 + 0.36 * luma(frost)), 0.0, 1.0), vForm.z);

  // 光自上方与指针一侧来：缘内暗带、顶底高光、一线亮边
  if (within < 18.0) {
    vec2 from = normalize(mix(vec2(0.0, -1.0), uAim, 0.55) + vec2(1e-4, 0.0));
    float facing = dot(n, from);
    float flank = 1.0 - abs(facing);
    float bump = within < 7.0 ? smoothstep(0.0, 7.0, within) : 1.0 - smoothstep(7.0, 18.0, within);
    c *= 1.0 - 0.019 * (max(facing, 0.0) * bump + flank * (1.0 - smoothstep(5.0, 17.0, within)));
    float shine = abs(facing * facing * facing) * (facing > 0.0 ? 1.9 : 0.8);
    c += (1.0 - c) * mix(0.099, 0.0825, uDark) * shine * max(1.0 - within / 6.0, 0.0);
    c = min(c + mix(0.3, 0.42, uDark) * shine * line(-d, 1.02) / max(inside, 1e-4), vec3(1.0));
  }
  float reach = min(12.0, 0.6 * halfMin);
  if (within < reach) {
    vec2 edge = vAt - n * d;
    vec3 far = frostAt(edge + n * 60.0);
    vec3 near = max(0.42 * frostAt(edge + n * 20.0) + 0.34 * frostAt(edge + n * 40.0) + 0.24 * far, 0.62 * far);
    float hue = max(max(near.r, near.g), near.b) - min(min(near.r, near.g), near.b);
    vec3 more = max(near - frostAt(edge), vec3(0.0));
    float peak = max(max(more.r, more.g), more.b);
    float wash = 1.0 - within / reach;
    c += (1.0 - c) * more * inversesqrt(0.05 + peak) * smoothstep(0.008, 0.075, hue) * (0.3 * wash * wash + 0.66 * line(-d, 1.2));
  }
  if (vSpot.z > 0.00001) {
    vec2 g = (vAt - vSpot.xy) / max(vDye.w, 1.0);
    float glow = vSpot.z * exp(-dot(g, g));
    float cl = max(luma(c), 1e-4);
    c *= pow(cl, 1.0 / (1.0 + glow)) / cl;
    c = mix(c, vec3(1.0), clamp(vSpot.w * max(1.0 - length(g) * 0.7, 0.0), 0.0, 1.0));
  }
  c = clamp(c, 0.0, 1.0);

  float a = inside + shade * (1.0 - inside);
  gl_FragColor = vec4(c * inside, a) * vForm.y;
}`

const BLUR = /* glsl */ `
varying vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uStep;
void main() {
  vec3 c = texture2D(uTex, vUv).rgb * 0.16100337;
  c += (texture2D(uTex, vUv + uStep * 1.440286).rgb + texture2D(uTex, vUv - uStep * 1.440286).rgb) * 0.26553729;
  c += (texture2D(uTex, vUv + uStep * 3.363547).rgb + texture2D(uTex, vUv - uStep * 3.363547).rgb) * 0.12313370;
  c += (texture2D(uTex, vUv + uStep * 5.293178).rgb + texture2D(uTex, vUv - uStep * 5.293178).rgb) * 0.03082732;
  gl_FragColor = vec4(c, 1.0);
}`

const SHRINK = /* glsl */ `
varying vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uStep;
vec3 tap(vec2 o) { return pow(texture2D(uTex, vUv + o * uStep).rgb, vec3(${GAMMA})); }
void main() { gl_FragColor = vec4((tap(vec2(-0.25)) + tap(vec2(0.25)) + tap(vec2(0.25, -0.25)) + tap(vec2(-0.25, 0.25))) * 0.25, 1.0); }`

const target = () =>
  new WebGLRenderTarget(1, 1, {
    type: HalfFloatType,
    minFilter: LinearFilter,
    magFilter: LinearFilter,
    depthBuffer: false,
  })

export type Blit = (m: ShaderMaterial, dst: WebGLRenderTarget | null) => void

export class Glass {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>
  private a = target()
  private b = target()
  useBytes() {
    this.a.texture.type = this.b.texture.type = UnsignedByteType
  }
  private panes: InstancedInterleavedBuffer
  private shrink: ShaderMaterial
  private blur: ShaderMaterial

  constructor(pass: (uniforms: ShaderMaterial['uniforms'], fragment: string) => ShaderMaterial) {
    this.shrink = pass({ uTex: { value: null }, uStep: { value: new Vector2() } }, SHRINK)
    this.blur = pass({ uTex: { value: null }, uStep: { value: new Vector2() } }, BLUR)
    const g = new InstancedBufferGeometry()
    const quad = new PlaneGeometry(2, 2)
    g.index = quad.index
    g.setAttribute('position', quad.attributes.position)
    this.panes = new InstancedInterleavedBuffer(new Float32Array(PANE_MAX * PANE_FLOATS), PANE_FLOATS)
    this.panes.setUsage(DynamicDrawUsage)
    ;['aBox', 'aForm', 'aDye', 'aSpot'].forEach((name, i) =>
      g.setAttribute(name, new InterleavedBufferAttribute(this.panes, 4, i * 4)),
    )
    g.instanceCount = 0
    this.mesh = new Mesh(
      g,
      new ShaderMaterial({
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        side: DoubleSide,
        depthTest: false,
        depthWrite: false,
        transparent: true,
        blending: CustomBlending,
        blendSrc: OneFactor,
        blendDst: OneMinusSrcAlphaFactor,
        uniforms: {
          uSharp: { value: null },
          uFrost: { value: this.a.texture },
          uView: { value: new Vector2(1, 1) },
          uAim: { value: new Vector2(0, -1) },
          uPx: { value: 1 },
          uDark: { value: 0 },
          uVeil: { value: 0 },
        },
      }),
    )
    this.mesh.frustumCulled = false
  }

  get active(): boolean {
    return this.mesh.geometry.instanceCount > 0
  }

  resize(w: number, h: number, dpr: number) {
    for (const t of [this.a, this.b])
      t.setSize(Math.max(1, Math.ceil(w / FROST_DIV)), Math.max(1, Math.ceil(h / FROST_DIV)))
    const u = this.mesh.material.uniforms
    ;(u.uView.value as Vector2).set(w, h)
    u.uPx.value = 1 / dpr
  }

  set(sheet: GlassSheet, dark: number, aimX: number, aimY: number, veil: number) {
    ;(this.panes.array as Float32Array).set(sheet.data)
    this.panes.needsUpdate = true
    this.mesh.geometry.instanceCount = sheet.count
    const u = this.mesh.material.uniforms
    u.uDark.value = dark
    u.uVeil.value = veil
    ;(u.uAim.value as Vector2).set(aimX, aimY)
  }

  frost(picture: Texture, blit: Blit) {
    const { width, height } = this.a
    this.mesh.material.uniforms.uSharp.value = picture
    this.shrink.uniforms.uTex.value = picture
    ;(this.shrink.uniforms.uStep.value as Vector2).set(1 / width, 1 / height)
    blit(this.shrink, this.a)
    this.blur.uniforms.uTex.value = this.a.texture
    ;(this.blur.uniforms.uStep.value as Vector2).set(1 / width, 0)
    blit(this.blur, this.b)
    this.blur.uniforms.uTex.value = this.b.texture
    ;(this.blur.uniforms.uStep.value as Vector2).set(0, 1 / height)
    blit(this.blur, this.a)
  }

  dispose() {
    this.a.dispose()
    this.b.dispose()
    this.mesh.geometry.dispose()
    for (const m of [this.shrink, this.blur, this.mesh.material]) m.dispose()
  }
}
