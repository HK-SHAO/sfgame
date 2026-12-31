// 风的可视化：示踪丝带（全 GPU 求值）、冷热气团、飞机尾迹
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DataTexture,
  DoubleSide,
  FloatType,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  NearestFilter,
  NoColorSpace,
  NormalBlending,
  PlaneGeometry,
  RGBAFormat,
  RGBAIntegerFormat,
  UnsignedShortType,
  ShaderMaterial,
  Vector2,
} from 'three'
import { AIR_GLSL, COLD, HOT, air } from './air.ts'
import { TRACER_COUNT, TRACER_TEX_W, TRACER_SCALE, TRACER_BIAS } from '../worker/protocol.ts'
import { fadeRetention, PLANE_TRAIL_FADE, PLANE_TRAIL_MAX_POINTS } from '../sim/trail.ts'
import { FLUID_MARGIN } from '../sim/terrain.ts'

const floatTexture = (w: number, h: number) => {
  const t = new DataTexture(new Float32Array(w * h * 4), w, h, RGBAFormat, FloatType)
  t.minFilter = NearestFilter
  t.magFilter = NearestFilter
  t.colorSpace = NoColorSpace
  return t
}

// 每行一条折线：顶点着色器在 texel 间做 Catmull-Rom 求值并展开成带，CPU 零曲线计算
const RIBBON_VERTEX = /* glsl */ `
${AIR_GLSL}
#ifdef TRACER_LINES
uniform highp usampler2D uLines;
#else
uniform highp sampler2D uLines;
#endif
uniform vec2 uWidth;
uniform float uSpreadZ;
attribute float aRow;
varying float vAlpha;
varying float vSide;
varying float vAlong;
varying vec2 vAt;
vec4 knot(int row, int k, int n) {
  ivec2 at = ivec2(clamp(k, 0, n - 1) + 1, row);
#ifdef TRACER_LINES
  uvec4 data = texelFetch(uLines, at, 0);
  uvec2 high = uvec2(data.w & 255u, data.w >> 8u);
  vec2 xy = (vec2(data.xy | (high << 16u)) - ${TRACER_BIAS.toFixed(1)}) / ${TRACER_SCALE.toFixed(1)};
  return vec4(xy, float(data.z) / 65535.0, 0.0);
#else
  return texelFetch(uLines, at, 0);
#endif
}
void main() {
  int row = int(aRow);
  int n = int(texelFetch(uLines, ivec2(0, row), 0).r);
  if (n < 2) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float s = position.x * float(n - 1);
  int k = min(int(s), n - 2);
  float f = s - float(k);
  vec4 a = knot(row, k - 1, n), b = knot(row, k, n), c = knot(row, k + 1, n), d = knot(row, k + 2, n);
  vec2 p = 0.5 * (2.0 * b.xy + (c.xy - a.xy) * f + (2.0 * a.xy - 5.0 * b.xy + 4.0 * c.xy - d.xy) * f * f + (3.0 * b.xy - a.xy - 3.0 * c.xy + d.xy) * f * f * f);
  vec2 t = 0.5 * ((c.xy - a.xy) + (4.0 * a.xy - 10.0 * b.xy + 8.0 * c.xy - 2.0 * d.xy) * f + (9.0 * b.xy - 3.0 * a.xy - 9.0 * c.xy + 3.0 * d.xy) * f * f);
  float len = length(t);
  vec2 nrm = len > 1e-4 ? vec2(-t.y, t.x) / len : vec2(0.0, 1.0);
  vAlpha = mix(b.z, c.z, f);
  vSide = position.y;
  vAlong = position.x;
  p += nrm * position.y * mix(uWidth.x, uWidth.y, position.x);
  vAt = vec2(p.x, -p.y);
  float z = uSpreadZ > 0.0 ? -4.2 - hash21(vec2(aRow, 1.7)) * uSpreadZ : 0.0;
  gl_Position = projectionMatrix * viewMatrix * vec4(behind(vAt, z), 1.0);
}`

const instanced = (a: Float32Array) => new InstancedBufferAttribute(a, 1)

function ribbons(rows: number, segments: number): InstancedBufferGeometry {
  const g = new InstancedBufferGeometry()
  const pos = new Float32Array((segments + 1) * 6)
  const idx: number[] = []
  for (let i = 0; i <= segments; i++) {
    pos.set([i / segments, -1, 0, i / segments, 1, 0], i * 6)
    if (i < segments) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3)
  }
  g.setAttribute('position', new BufferAttribute(pos, 3))
  g.setIndex(idx)
  g.instanceCount = rows
  return g
}

export class Wind {
  readonly group = new Group()
  private lines = new DataTexture(
    new Uint16Array(TRACER_TEX_W * TRACER_COUNT * 4),
    TRACER_TEX_W,
    TRACER_COUNT,
    RGBAIntegerFormat,
    UnsignedShortType,
  )
  private oldTrail!: Mesh
  private lastTime = -1
  private trail = floatTexture(PLANE_TRAIL_MAX_POINTS + 3, 1)
  private uWind = { value: new Color(0xffffff) }
  private uTrail = { value: new Color(0xffffff) }
  private old = floatTexture(PLANE_TRAIL_MAX_POINTS + 3, 1)
  private uFade = { value: 0 }
  private airMesh: Mesh

  constructor() {
    this.airMesh = new Mesh(new PlaneGeometry(1, 1), this.airMaterial())
    this.airMesh.renderOrder = 5
    this.airMesh.frustumCulled = false
    this.group.add(this.airMesh)

    const g = ribbons(TRACER_COUNT, 44)
    const rows = new Float32Array(TRACER_COUNT).map((_, i) => i)
    g.setAttribute('aRow', instanced(rows))
    this.add(
      g,
      this.lines,
      this.uWind,
      new Vector2(0.02, 0.095),
      2.4,
      10,
      /* glsl */ `
  float t = airAt(vAt).z;
  vec3 c = mix(uTint, vec3(1.0, 0.5, 0.2), clamp(t * 1.3, 0.0, 1.0));
  c = mix(c, vec3(0.42, 0.72, 1.0), clamp(-t * 1.3, 0.0, 1.0));
  float edge = max(0.0, 1.0 - vSide * vSide);
  gl_FragColor = vec4(c * (1.0 + abs(t) * 0.25), clamp(vAlpha, 0.0, 1.0) * edge * (0.5 + 0.35 * smoothstep(0.9, 1.0, vAlong)) * mix(1.0, 0.55, clamp(abs(t), 0.0, 1.0)) * smoothstep(-0.1, 0.7, clearance(vAt)));`,
    )

    const tg = ribbons(1, 420)
    tg.setAttribute('aRow', instanced(new Float32Array(1)))
    for (const [tex, fade] of [
      [this.trail, { value: 1 }],
      [this.old, this.uFade],
    ] as const) {
      const mesh = this.add(
        tg,
        tex,
        this.uTrail,
        new Vector2(0.05, 0.42),
        0,
        11,
        /* glsl */ `
  float edge = max(0.0, 1.0 - vSide * vSide);
  float core = smoothstep(0.55, 1.0, edge);
  gl_FragColor = vec4(mix(uTint, vec3(1.0), core * 0.7) * (1.0 + core * 0.5), vAlpha * uFade * (edge * 0.42 + core * 0.3));`,
        fade,
      )
      if (tex === this.old) this.oldTrail = mesh
    }
  }

  private add(
    g: BufferGeometry,
    tex: DataTexture,
    tint: { value: Color },
    width: Vector2,
    z: number,
    order: number,
    body: string,
    fade = { value: 1 },
  ) {
    const m = new Mesh(
      g,
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        defines: tex === this.lines ? { TRACER_LINES: 1 } : {},
        uniforms: {
          ...air,
          uLines: { value: tex },
          uWidth: { value: width },
          uSpreadZ: { value: z },
          uTint: tint,
          uFade: fade,
        },
        vertexShader: RIBBON_VERTEX,
        fragmentShader: `${AIR_GLSL}
uniform vec3 uTint;
uniform float uFade;
varying float vAlpha;
varying float vSide;
varying float vAlong;
varying vec2 vAt;
void main() {${body}
}`,
      }),
    )
    m.frustumCulled = false
    m.renderOrder = order
    this.group.add(m)
    return m
  }

  // 冷热气团：噪声沿当地速度平流（双相位交叠消除拉伸），热如焰流、冷如寒雾
  private airMaterial() {
    return new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: NormalBlending,
      uniforms: { ...air, uHot: { value: HOT }, uCold: { value: COLD } },
      vertexShader: `${AIR_GLSL}
varying vec2 vAt; void main() { vAt = (modelMatrix * vec4(position, 1.0)).xy; gl_Position = projectionMatrix * viewMatrix * vec4(behind(vAt, -4.4), 1.0); }`,
      fragmentShader: /* glsl */ `
${AIR_GLSL}
uniform vec3 uHot, uCold;
varying vec2 vAt;
// 每个相位只在自己权重为零的瞬间换种子，否则整团气会一跳一跳
float flow(vec2 v, float turn, float scale) {
  vec2 q = vAt - v * (fract(turn) - 0.5) * 1.4 + floor(turn) * 3.17;
  return vnoise(q * scale) * 0.62 + vnoise(q * scale * 2.3 + 5.0) * 0.38;
}
void main() {
  vec3 a = airAt(vAt);
  float m = abs(a.z);
  if (m < 0.03) discard;
  float turn = uTime * 0.7;
  float n = mix(flow(a.xy, turn, 0.42), flow(a.xy, turn + 0.5, 0.42), 0.5 + 0.5 * cos(turn * 6.2831853));
  float body = smoothstep(0.03, 1.5, m) * smoothstep(0.0, 1.6, clearance(vAt));
  float wisps = smoothstep(0.34, 0.72, n + body * 0.16);
  vec3 hot = mix(uHot, vec3(1.0, 0.72, 0.3), smoothstep(0.8, 3.0, m) * wisps);
  vec3 cold = mix(uCold, vec3(0.72, 0.9, 1.0), smoothstep(0.8, 3.0, m) * wisps);
  gl_FragColor = vec4(a.z > 0.0 ? hot : cold, body * (0.12 + 0.44 * wisps));
}`,
    })
  }

  build(world: { w: number; h: number }, tint: number, trailTint: number) {
    this.uWind.value.set(tint)
    this.uTrail.value.set(trailTint)
    const w = world.w + FLUID_MARGIN * 2
    const h = world.h + FLUID_MARGIN
    this.airMesh.position.set(world.w / 2, -(world.h - FLUID_MARGIN) / 2, -0.8)
    this.airMesh.scale.set(w, h, 1)
    ;(this.trail.image.data as Float32Array)[0] = 0
    this.trail.needsUpdate = true
    this.uFade.value = 0
    this.lastTime = -1
  }

  releaseTextures() {
    this.lines.dispose()
    this.trail.dispose()
    this.old.dispose()
  }

  setTracers(data: Uint16Array): Uint16Array {
    const old = this.lines.image.data as Uint16Array
    this.lines.image.data = data as never
    this.lines.needsUpdate = true
    return old
  }

  // 尾迹末点恒接在机身上；时刻晚于当前显示的采样先不画
  setTrail(points: Float32Array, time: number, head: { x: number; y: number }) {
    if (time === this.lastTime) return
    this.lastTime = time
    const d = this.trail.image.data as Float32Array
    let n = 0
    for (let i = 0; i < points.length && points[i + 2] < time; i += 3) {
      const o = ++n * 4
      d[o] = points[i]
      d[o + 1] = points[i + 1]
      d[o + 2] = fadeRetention(time, points[i + 2], PLANE_TRAIL_FADE)
    }
    if (n > 0) {
      const o = ++n * 4
      d[o] = head.x
      d[o + 1] = head.y
      d[o + 2] = 1
    }
    d[0] = n
    this.trail.needsUpdate = true
  }

  // 重开：现有尾迹留作残影，渐渐散去
  releaseTrail() {
    ;(this.old.image.data as Float32Array).set(this.trail.image.data as Float32Array)
    this.old.needsUpdate = true
    this.uFade.value = 1
  }

  step(dt: number) {
    this.uFade.value *= Math.exp(-dt * 3.2)
    if (this.uFade.value < 0.01) this.uFade.value = 0
    this.oldTrail.visible = this.uFade.value > 0
  }
}
