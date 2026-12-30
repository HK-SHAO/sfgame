// 远景：全屏天幕（天体/星/极光）、三层山峦剪影、低多边形云海
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Group,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  Vector2,
  Vector3,
} from 'three'
import { AIR_GLSL, air } from './air.ts'
import type { Theme } from './themes.ts'
import { noise2, rng } from './noise.ts'

const sky = {
  uTop: { value: new Color() },
  uMid: { value: new Color() },
  uLow: { value: new Color() },
  uSun: { value: new Color() },
  uSunAt: { value: new Vector3() },
  uFlags: { value: new Vector3() },
  uAspect: { value: 1 },
  uDrift: { value: new Vector2() },
}

const sea = {
  uSeaLow: { value: new Color() },
  uSeaHigh: { value: new Color() },
  uSeaFar: { value: new Color() },
  uLight: { value: new Vector3() },
}

const LAYERS = [
  { z: -58, h: 17, step: 5, mix: 0 },
  { z: -100, h: 31, step: 8, mix: 0.45 },
  { z: -160, h: 50, step: 13, mix: 0.8 },
]

export class Backdrop {
  readonly group = new Group()
  private ridges = new Group()
  private seaMesh: Mesh
  private floor = { value: 0 }

  constructor() {
    const skyMesh = new Mesh(
      new PlaneGeometry(2, 2),
      new ShaderMaterial({
        depthTest: false,
        depthWrite: false,
        uniforms: { ...air, ...sky },
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }',
        fragmentShader: /* glsl */ `
${AIR_GLSL}
varying vec2 vUv;
uniform vec3 uTop, uMid, uLow, uSun, uSunAt, uFlags;
uniform float uAspect;
uniform vec2 uDrift;
void main() {
  float y = vUv.y;
  vec3 c = mix(uLow, uMid, smoothstep(0.22, 0.62, y));
  c = mix(c, uTop, smoothstep(0.55, 1.02, y));
  vec2 p = vec2((vUv.x - 0.5) * uAspect, vUv.y) + uDrift;
  vec2 s = vec2((uSunAt.x - 0.5) * uAspect, uSunAt.y);
  float d = length(p - s);
  // 竖屏下按画幅收小日盘，否则占去半边天
  float fit = min(1.0, 0.3 + uAspect * 0.5);
  d /= fit;
  float r = uSunAt.z;
  float n = vnoise(vec2(p.x * 2.2 + uTime * 0.012, y * 9.0)) * 0.6 + vnoise(vec2(p.x * 5.0 - uTime * 0.02, y * 21.0)) * 0.4;
  float wisp = smoothstep(0.56, 0.86, n) * smoothstep(0.35, 0.6, y) * (1.0 - uFlags.y * 0.75);
  c = mix(c, uLow * 1.08, wisp * 0.5);
  if (uFlags.y > 0.0) {
    vec2 g = p * 46.0;
    vec2 id = floor(g);
    float h = hash21(id);
    float tw = 0.55 + 0.45 * sin(uTime * (0.8 + h * 2.4) + h * 40.0);
    vec2 o = fract(g) - 0.5 - (vec2(hash21(id + 3.7), hash21(id + 9.1)) - 0.5) * 0.7;
    float star = step(0.82, h) * smoothstep(0.1 + 0.08 * h, 0.0, length(o)) * tw;
    c += vec3(0.95, 0.97, 1.0) * star * smoothstep(0.35, 0.7, y) * uFlags.y * 1.5;
  }
  if (uFlags.z > 0.0) {
    for (int i = 0; i < 3; i++) {
      float fi = float(i);
      float base = 0.62 + fi * 0.1 + 0.07 * sin(p.x * (1.7 + fi * 0.6) + uTime * (0.09 + fi * 0.03) + fi * 2.0) + 0.03 * sin(p.x * 5.1 - uTime * 0.13);
      float v = y - base;
      float ray = 0.6 + 0.4 * vnoise(vec2(p.x * 11.0 + fi * 7.0, uTime * 0.35));
      float a = smoothstep(-0.015, 0.02, v) * exp(-max(v, 0.0) * (8.0 - fi)) * ray;
      c += mix(vec3(0.1, 0.95, 0.62), vec3(0.55, 0.3, 1.0), clamp(v * 5.0 + fi * 0.25, 0.0, 1.0)) * a * 0.42 * uFlags.z;
    }
  }
  float disc = smoothstep(r, r * 0.93, d);
  if (uFlags.x > 0.5) {
    float cr = smoothstep(r * 0.2, r * 0.0, abs(length((p - s) / fit - vec2(-r * 0.3, r * 0.25)) - r * 0.2));
    c += uSun * (0.3 * exp(-d * 7.0) + 0.16 * exp(-d * 2.2));
    c = mix(c, uSun * (1.15 - cr * 0.12), disc);
  } else {
    float ang = atan(p.y - s.y, p.x - s.x);
    float rays = 0.5 + 0.5 * sin(ang * 12.0 + uTime * 0.12) * sin(ang * 7.0 - uTime * 0.07);
    c += uSun * (0.34 * exp(-d * 6.5) + 0.16 * exp(-d * 1.7) * (0.75 + 0.45 * rays));
    c = mix(c, uSun * 1.55, disc);
  }
  gl_FragColor = vec4(c, 1.0);
}`,
      }),
    )
    skyMesh.frustumCulled = false
    skyMesh.renderOrder = -100
    this.group.add(skyMesh, this.ridges)

    const g = new PlaneGeometry(560, 450, 108, 100)
    g.rotateX(-Math.PI / 2)
    g.translate(0, 0, -65)
    this.seaMesh = new Mesh(
      g,
      new ShaderMaterial({
        side: DoubleSide,
        transparent: true,
        depthWrite: false,
        uniforms: { ...air, ...sea, uFloor: this.floor },
        vertexShader: /* glsl */ `
${AIR_GLSL}
varying vec3 vP;
varying float vH;
void main() {
  vec3 p = (modelMatrix * vec4(position, 1.0)).xyz;
  float a = vnoise(p.xz * 0.075 + vec2(uTime * 0.045, 0.0));
  float b = vnoise(p.xz * 0.19 - vec2(uTime * 0.05, uTime * 0.02));
  vH = a * 0.7 + b * 0.3;
  p.y += (vH - 0.5) * 6.5 * smoothstep(-260.0, -10.0, p.z);
  vP = p;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`,
        // 近侧云海只在脚下悬空处出现：有实体的列让出剖面岩层
        fragmentShader: /* glsl */ `
${AIR_GLSL}
uniform float uFloor;
varying vec3 vP;
varying float vH;
uniform vec3 uSeaLow, uSeaHigh, uSeaFar, uLight;
void main() {
  vec3 n = normalize(cross(dFdx(vP), dFdy(vP)));
  n *= sign(n.y);
  float l = 0.5 + 0.5 * dot(n, normalize(uLight));
  vec3 c = mix(uSeaLow, uSeaHigh, smoothstep(0.1, 0.95, l * 0.72 + vH * 0.36));
  c = mix(c, uSeaFar, smoothstep(-25.0, -230.0, vP.z));
  float open = texture2D(uField, clamp(uFieldMap.xy + vec2(vP.x, uFloor) * uFieldMap.zw, 0.01, 0.99)).a;
  gl_FragColor = vec4(c, (1.0 - smoothstep(-90.0, -270.0, vP.z)) * mix(1.0, smoothstep(0.3, 0.9, open), smoothstep(-6.0, 0.0, vP.z)));
}`,
      }),
    )
    this.seaMesh.renderOrder = -40
    this.group.add(this.seaMesh)
  }

  setTheme(th: Theme) {
    sky.uTop.value.set(th.sky[0])
    sky.uMid.value.set(th.sky[1])
    sky.uLow.value.set(th.sky[2])
    sky.uSun.value.set(th.sun)
    sky.uSunAt.value.set(...th.sunAt)
    sky.uFlags.value.set(th.moon ? 1 : 0, th.stars, th.aurora)
    sea.uSeaLow.value.set(th.sea[0])
    sea.uSeaHigh.value.set(th.sea[1])
    sea.uSeaFar.value.set(th.sky[2])
    sea.uLight.value.set(...th.lightDir)
    air.uMist.value.set(th.sea[0]).lerp(sea.uSeaHigh.value, 0.45)
    air.uHaze.value.set(th.sky[1]).lerp(sky.uLow.value, 0.5)
  }

  build(th: Theme, world: { w: number; h: number }, seed: number) {
    this.floor.value = world.h - 2
    this.seaMesh.position.set(world.w / 2, air.uSea.value, 0)
    for (const m of this.ridges.children) {
      ;(m as Mesh).geometry.dispose()
      ;((m as Mesh).material as ShaderMaterial).dispose()
    }
    this.ridges.clear()
    const near = new Color(th.far[0])
    const far = new Color(th.far[1])
    LAYERS.forEach((l, li) => {
      const base = near.clone().lerp(far, l.mix)
      this.ridges.add(ridge(l, base, world, seed + li * 101))
    })
  }

  frame(aspect: number, dx: number, dy: number) {
    sky.uAspect.value = aspect
    sky.uDrift.value.set(dx, dy)
  }
}

// 一层山脊：折线轮廓 + 两排抖动内点，逐面着色模拟朝向明暗（不参与灯光，成本恒定）
function ridge(l: (typeof LAYERS)[number], base: Color, world: { w: number; h: number }, seed: number): Mesh {
  const rand = rng(seed)
  const half = 130 - l.z * 1.3
  const bottom = air.uSea.value - 6
  const cols = Math.ceil((half * 2) / l.step)
  const top: number[][] = []
  const mid: number[][] = []
  const low: number[][] = []
  for (let i = 0; i <= cols; i++) {
    const x = world.w / 2 - half + i * l.step
    const n = noise2(x * 0.021 + seed * 0.37, seed * 1.7) * 0.7 + noise2(x * 0.09 + seed, 3.3) * 0.3
    const peak = l.h * (0.12 + 1.15 * n * n) + (i % 2 ? l.h * 0.12 * rand() : 0)
    const j = () => (rand() - 0.5) * l.step * 0.6
    top.push([x + j(), bottom + 6 + peak, l.z])
    mid.push([x + j(), bottom + 6 + peak * (0.45 + rand() * 0.2), l.z + peak * 0.35])
    low.push([x, bottom, l.z + peak * 0.7])
  }
  const pos: number[] = []
  const col: number[] = []
  const c = new Color()
  const sunny = Math.sign(sea.uLight.value.x)
  const tri = (a: number[], b: number[], d: number[]) => {
    pos.push(...a, ...b, ...d)
    const e1 = new Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2])
    const e2 = new Vector3(d[0] - a[0], d[1] - a[1], d[2] - a[2])
    const n = e1.cross(e2).normalize()
    if (n.z < 0) n.negate()
    const shade = 0.93 + 0.2 * n.x * sunny + 0.13 * n.y + (rand() - 0.5) * 0.05
    c.copy(base).multiplyScalar(shade)
    for (let k = 0; k < 3; k++) col.push(c.r, c.g, c.b)
  }
  for (let i = 0; i < cols; i++) {
    tri(top[i], mid[i], top[i + 1])
    tri(top[i + 1], mid[i], mid[i + 1])
    tri(mid[i], low[i], mid[i + 1])
    tri(mid[i + 1], low[i], low[i + 1])
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
  g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3))
  // 山脚没入雾：逐像素按高度混合，雾线平滑而非沿三角面断开
  const m = new Mesh(
    g,
    new ShaderMaterial({
      side: DoubleSide,
      uniforms: { uMist: air.uMist, uFoot: { value: new Vector2(bottom + 4, l.h * 0.62) } },
      vertexShader:
        'attribute vec3 color; varying vec3 vC; varying float vY; void main() { vC = color; vY = position.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec3 vC; varying float vY; uniform vec3 uMist; uniform vec2 uFoot;
void main() { float k = 1.0 - clamp((vY - uFoot.x) / uFoot.y, 0.0, 1.0); gl_FragColor = vec4(mix(vC, uMist, k * k * 0.95), 1.0); }`,
    }),
  )
  m.renderOrder = -50
  return m
}
