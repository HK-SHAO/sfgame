// GPU 粒子：一次性爆发（CPU 弹道）与主题天气（顶点着色器解析运动，零上传）
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DynamicDrawUsage,
  Group,
  NormalBlending,
  Points,
  ShaderMaterial,
  Vector3,
} from 'three'
import { AIR_GLSL, air } from './air.ts'
import { Bursts } from './bursts.ts'
import type { Theme, Weather } from './themes.ts'
import { rng } from './noise.ts'

const WEATHER_MAX = 220
// 纸片边缘按屏幕像素抗锯齿：点精灵内部不受 MSAA 覆盖
const SHEET = 'float sheet(float d) { float w = max(fwidth(d), 1e-4); return smoothstep(w, -w, d); }'
const WEATHER_KIND: Record<Weather, number> = { petal: 0, ember: 1, snow: 2, firefly: 3, confetti: 4, stardust: 5 }

export class Particles {
  readonly group = new Group()
  readonly bursts = new Bursts()
  // 点尺寸换算：世界单位 → 像素（按相机距离透视）
  readonly uPixel = { value: 1 }
  private burst: Points
  private burstGeometry = new BufferGeometry()
  private weather: Points<BufferGeometry, ShaderMaterial>
  private uKind = { value: 0 }
  private uTint = { value: new Color() }
  private uBox = { value: new Vector3() }

  constructor() {
    const { position, color, look } = this.bursts
    for (const [name, data, n] of [
      ['position', position, 3],
      ['aColor', color, 3],
      ['aLook', look, 4],
    ] as const) {
      this.burstGeometry.setAttribute(name, new BufferAttribute(data, n).setUsage(DynamicDrawUsage))
    }
    const burst = new Points(
      this.burstGeometry,
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { uPixel: this.uPixel },
        vertexShader: /* glsl */ `
uniform float uPixel;
attribute vec3 aColor;
attribute vec4 aLook;
varying vec3 vColor;
varying vec4 vLook;
void main() {
  vColor = aColor;
  vLook = aLook;
  vec4 mv = viewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  float s = aLook.z > 1.5 ? aLook.x * (1.0 - aLook.y * aLook.y) : aLook.x * smoothstep(0.0, 0.45, aLook.y);
  gl_PointSize = aLook.y <= 0.0 ? 0.0 : s * uPixel / -mv.z;
}`,
        fragmentShader: /* glsl */ `
varying vec3 vColor;
varying vec4 vLook;
${SHEET}
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float a;
  vec3 c = vColor;
  if (vLook.z > 1.5) {
    float r = length(p);
    a = smoothstep(0.72, 0.9, r) * smoothstep(1.0, 0.93, r) * vLook.y;
  } else if (vLook.z > 0.5) {
    float s = sin(vLook.w), k = cos(vLook.w);
    p = mat2(k, -s, s, k) * p;
    p.x /= 0.25 + 0.75 * abs(cos(vLook.w * 0.7));
    a = sheet(max(abs(p.x) * 1.5, abs(p.y)) - 0.62) * smoothstep(0.0, 0.25, vLook.y);
    c *= 0.8 + 0.4 * abs(cos(vLook.w * 0.7));
  } else {
    float r = length(p);
    a = smoothstep(1.0, 0.1, r) * vLook.y;
    c *= 1.0 + 1.4 * smoothstep(0.5, 0.0, r);
  }
  if (a < 0.01) discard;
  gl_FragColor = vec4(c, a);
}`,
      }),
    )
    this.burst = burst
    burst.frustumCulled = false
    burst.renderOrder = 30
    this.group.add(burst)

    const rand = rng(77)
    const seeds = new Float32Array(WEATHER_MAX * 3).map(() => rand())
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(seeds, 3))
    this.weather = new Points(
      g,
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { ...air, uPixel: this.uPixel, uKind: this.uKind, uTint: this.uTint, uBox: this.uBox },
        vertexShader: /* glsl */ `
${AIR_GLSL}
uniform float uPixel;
uniform float uKind;
uniform vec3 uTint;
uniform vec3 uBox;
varying vec3 vColor;
varying float vAlpha;
varying float vSpin;
void main() {
  vec3 s = position;
  float r = hash21(s.xy * 91.0);
  float t = uTime + r * 50.0;
  float fall = uKind < 0.5 ? 1.3 : uKind < 1.5 ? -1.5 : uKind < 2.5 ? 1.7 : uKind < 3.5 ? -0.12 : uKind < 4.5 ? 1.1 : -0.25;
  vec2 span = uBox.xy + vec2(50.0, 26.0);
  vec3 p;
  vec2 way = fract(s.xy + t * vec2(0.5 + r * 0.8, fall * (0.6 + 0.8 * r)) / span);
  p.x = way.x * span.x - 25.0 + sin(t * (0.5 + r)) * 1.6;
  p.y = 13.0 - way.y * span.y + cos(t * (0.4 + r * 0.7)) * 0.7;
  p.z = -13.0 + s.z * 24.0;
  vec3 gust = airAt(p.xy);
  p.xy += gust.xy * 0.22 * sin(t * 1.3 + r * 6.0);
  vSpin = t * (0.6 + r * 1.8);
  vColor = uTint;
  vAlpha = 0.85;
  float size = 0.34 + r * 0.22;
  if (uKind > 0.5 && uKind < 1.5) { size = 0.2 + 0.2 * r; vColor *= 1.6; vAlpha = 0.35 + 0.6 * abs(sin(t * 2.0)); }
  else if (uKind > 1.5 && uKind < 2.5) size = 0.24 + r * 0.26;
  else if (uKind > 2.5 && uKind < 3.5) { size = 0.75; vColor *= 1.5; vAlpha = pow(0.5 + 0.5 * sin(t * (0.9 + r)), 3.0); }
  else if (uKind > 3.5 && uKind < 4.5) vColor = 0.62 + 0.38 * cos(6.28 * (r + vec3(0.0, 0.33, 0.67)));
  else if (uKind > 4.5) { size = 0.55; vColor *= 1.4; vAlpha = pow(0.5 + 0.5 * sin(t * (1.2 + r * 2.0)), 2.0); }
  // 首尾相接处渐隐渐显：宽屏能看到边界外，不可凭空出没
  vec2 ends = smoothstep(0.0, 0.07, way) * smoothstep(1.0, 0.93, way);
  // 不飘过地底剖面
  vAlpha *= ends.x * ends.y * smoothstep(-0.6, 0.8, clearance(p.xy));
  vec4 mv = viewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = size * uPixel / -mv.z;
}`,
        fragmentShader: /* glsl */ `
uniform float uKind;
varying vec3 vColor;
varying float vAlpha;
varying float vSpin;
${SHEET}
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float a;
  if (uKind < 0.5 || (uKind > 3.5 && uKind < 4.5)) {
    float s = sin(vSpin), k = cos(vSpin);
    p = mat2(k, -s, s, k) * p;
    p.x /= 0.3 + 0.7 * abs(cos(vSpin * 0.8));
    a = uKind < 0.5 ? smoothstep(0.75, 0.6, length(p * vec2(1.5, 0.95))) : sheet(max(abs(p.x) * 1.6, abs(p.y)) - 0.6);
  } else if (uKind > 4.5) {
    vec2 q = abs(p);
    a = smoothstep(0.55, 0.0, length(p)) * 0.6 + smoothstep(0.09, 0.0, min(q.x, q.y)) * smoothstep(1.0, 0.1, max(q.x, q.y));
  } else {
    a = uKind > 1.5 && uKind < 2.5 ? smoothstep(0.95, 0.55, length(p)) : smoothstep(1.0, 0.0, length(p));
    if (uKind > 2.5) a = a * a;
  }
  a *= vAlpha;
  if (a < 0.01) discard;
  gl_FragColor = vec4(vColor, a);
}`,
      }),
    )
    this.weather.frustumCulled = false
    this.weather.renderOrder = 25
    this.group.add(this.weather)
  }

  setTheme(th: Theme, world: { w: number; h: number }) {
    this.uKind.value = WEATHER_KIND[th.weather]
    this.uTint.value.set(th.weatherTint)
    this.uBox.value.set(world.w, world.h, 0)
    const glow = th.weather === 'ember' || th.weather === 'firefly' || th.weather === 'stardust'
    this.weather.material.blending = glow ? AdditiveBlending : NormalBlending
    this.weather.geometry.setDrawRange(0, th.weather === 'snow' ? WEATHER_MAX : 90)
    this.bursts.clear()
  }

  step(dt: number) {
    this.bursts.step(dt)
    this.burst.visible = this.bursts.alive > 0
    if (!this.burst.visible) return
    for (const k of ['position', 'aColor', 'aLook']) this.burstGeometry.attributes[k].needsUpdate = true
  }
}
