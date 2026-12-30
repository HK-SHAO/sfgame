// 全场景共享的"空气"：流体场纹理 + 雾 + 时间。所有材质采样同一份场，
// 草木摇摆、地表受热泛光、旗面、热浪折射都由真实模拟驱动，无独立假动画
import {
  Color,
  DataTexture,
  DataUtils,
  DoubleSide,
  FrontSide,
  HalfFloatType,
  LinearFilter,
  MeshLambertMaterial,
  NoColorSpace,
  RedFormat,
  RGBAFormat,
  UnsignedByteType,
  Vector4,
  type IUniform,
  type WebGLProgramParametersWithUniforms,
} from 'three'
import { FIELD_TEMP_MAX, FIELD_VEL_SCALE } from '../sim/worker-protocol.ts'

const blank = () => {
  const t = new DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1, RGBAFormat, UnsignedByteType)
  t.needsUpdate = true
  return t
}

export const air = {
  uTime: { value: 0 },
  uField: { value: blank() } as IUniform<DataTexture>,
  // 地形有符号距离：发光与气团在触到实体前先淡尽，不被地表硬切
  uSolid: { value: blank() } as IUniform<DataTexture>,
  // 世界 → 场 uv：uv = xy * zw + offset（xy 存 offset）
  uFieldMap: { value: new Vector4(0, 0, 0, 0) },
  uMist: { value: new Color() },
  uHaze: { value: new Color() },
  uSea: { value: 0 },
}

export const HOT = new Color(0xff5a2c)
export const COLD = new Color(0x3d8bff)

export function bindField(nx: number, ny: number, cell: number, origin: number, solid: Float32Array) {
  air.uSolid.value.dispose()
  const s = new DataTexture(
    Uint16Array.from(solid, (d) => DataUtils.toHalfFloat(Math.max(-60, Math.min(60, d)))),
    nx,
    ny,
    RedFormat,
    HalfFloatType,
  )
  s.magFilter = s.minFilter = LinearFilter
  s.needsUpdate = true
  air.uSolid.value = s
  air.uField.value.dispose()
  const t = new DataTexture(new Uint8Array(nx * ny * 4).fill(128), nx, ny, RGBAFormat, UnsignedByteType)
  t.magFilter = LinearFilter
  t.minFilter = LinearFilter
  t.colorSpace = NoColorSpace
  t.needsUpdate = true
  air.uField.value = t
  air.uFieldMap.value.set(origin / nx, origin / ny, 1 / (cell * nx), 1 / (cell * ny))
}

export const AIR_GLSL = /* glsl */ `
uniform float uTime;
uniform sampler2D uField;
uniform sampler2D uSolid;
uniform vec4 uFieldMap;
uniform vec3 uMist;
uniform vec3 uHaze;
uniform float uSea;
vec3 airAt(vec2 scene) {
  vec3 s = texture2D(uField, uFieldMap.xy + vec2(scene.x, -scene.y) * uFieldMap.zw).rgb * 255.0 - 128.0;
  float t = s.z / 127.0;
  return vec3(s.x / ${FIELD_VEL_SCALE.toFixed(1)}, -s.y / ${FIELD_VEL_SCALE.toFixed(1)}, sign(t) * t * t * ${FIELD_TEMP_MAX.toFixed(1)});
}
// 气流画在装置之后：退后 z 并下移，抵消俯角视差，屏幕位置不变
vec3 behind(vec2 scene, float z) { return vec3(scene.x, scene.y + z * 0.194, z); }
float clearance(vec2 scene) { return texture2D(uSolid, uFieldMap.xy + vec2(scene.x, -scene.y) * uFieldMap.zw).r; }
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(hash21(i), hash21(i + vec2(1, 0)), f.x), mix(hash21(i + vec2(0, 1)), hash21(i + vec2(1, 1)), f.x), f.y);
}
// 近海面起雾，远处融入天际；玩法平面的剖面（z > 0）不起雾，地底一直可见
vec3 throughAir(vec3 c, vec3 wp) {
  float low = 1.0 - smoothstep(uSea - 0.5, uSea + 6.5, wp.y + 1.2 * sin(wp.x * 0.21 + uTime * 0.25) * cos(wp.z * 0.3));
  float far = smoothstep(-4.0, -46.0, wp.z) * 0.6;
  low *= 1.0 - smoothstep(-3.0, 0.5, wp.z);
  return mix(mix(c, uHaze, far), uMist, low * low * 0.92);
}
`

export interface PaintOptions {
  // 几何体不带 color / aGlow 属性，颜色全由 fragmentColor 给出
  plain?: boolean
  // 顶点在着色器里位移（旗面）：法线改由屏幕导数求
  facet?: boolean
  // 几何体自带正反两套绕序且法线同向（草叶），不可再翻转背面法线
  single?: boolean
  // 受当地气温映照（地表与植被）；角色自身不受热泛光，否则站在热源里会过曝
  heat?: boolean
  uniforms?: Record<string, IUniform>
  // 植被随风：位移 ∝ 当地风 × 高度权重
  sway?: number
  vertexHead?: string
  vertexBody?: string
  fragmentHead?: string
  // 覆写 diffuseColor.rgb / glow 的片元代码
  fragmentColor?: string
}

// 全场景唯一不透明材质族：Lambert（棱角或圆润由几何体法线决定） + 顶点色 + 自发光属性 aGlow + 受热泛光 + 雾
export function paintMaterial(opts: PaintOptions = {}): MeshLambertMaterial {
  const m = new MeshLambertMaterial({
    vertexColors: !opts.plain,
    flatShading: opts.facet ?? false,
    side: opts.single ? FrontSide : DoubleSide,
  })
  m.onBeforeCompile = (s: WebGLProgramParametersWithUniforms) => {
    Object.assign(s.uniforms, air, opts.uniforms)
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
${AIR_GLSL}
${opts.plain ? '' : 'attribute float aGlow;'}
varying float vGlow;
varying vec3 vWorld;
${opts.vertexHead ?? ''}`,
      )
      .replace(
        '#include <project_vertex>',
        `
vec4 wp4 = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  wp4 = instanceMatrix * wp4;
#endif
wp4 = modelMatrix * wp4;
${opts.plain ? 'vGlow = 0.0;' : 'vGlow = aGlow;'}
${
  opts.sway
    ? `
vec3 gust = airAt(wp4.xy + vec2(0.0, 1.5));
float flutter = sin(uTime * 3.1 + wp4.x * 0.9 + wp4.z * 1.7) * 0.5 + sin(uTime * 5.3 + wp4.x * 2.1) * 0.25;
float lean = transformed.y * transformed.y * ${opts.sway.toFixed(3)};
wp4.x += lean * (gust.x * (1.0 + 0.35 * flutter) + 0.35 * flutter);
wp4.z += lean * 0.5 * flutter;`
    : ''
}
${opts.vertexBody ?? ''}
vWorld = wp4.xyz;
vec4 mvPosition = viewMatrix * wp4;
gl_Position = projectionMatrix * mvPosition;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `
#if defined( USE_ENVMAP ) || defined( DISTANCE ) || defined ( USE_SHADOWMAP ) || NUM_SPOT_LIGHT_COORDS > 0
  vec4 worldPosition = wp4;
#endif`,
      )
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
${AIR_GLSL}
varying float vGlow;
varying vec3 vWorld;
${opts.fragmentHead ?? ''}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
float glow = vGlow;
${opts.fragmentColor ?? ''}`,
      )
      .replace(
        '#include <opaque_fragment>',
        `
outgoingLight += diffuseColor.rgb * glow * 1.6;
${
  opts.heat
    ? `float heat = airAt(vWorld.xy + vec2(0.0, 1.4)).z * exp(-abs(vWorld.z) * 0.12);
outgoingLight += diffuseColor.rgb * (vec3(1.5, 0.42, 0.1) * clamp(heat * 0.45, 0.0, 1.3) + vec3(0.05, 0.3, 0.95) * clamp(-heat * 0.45, 0.0, 1.2));`
    : ''
}
outgoingLight = throughAir(outgoingLight, vWorld);
#include <opaque_fragment>`,
      )
  }
  const { uniforms: _, ...key } = opts
  m.customProgramCacheKey = () => JSON.stringify(key)
  return m
}
