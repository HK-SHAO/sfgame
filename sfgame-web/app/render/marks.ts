// 平面标记：光晕、虚线目标圈、按压进度、光柱——共用一张四边形，片元里画形状
import { AdditiveBlending, Color, Mesh, NormalBlending, PlaneGeometry, ShaderMaterial, type Blending } from 'three'
import { AIR_GLSL, air } from './air.ts'

const QUAD = new PlaneGeometry(2, 2)

function mark(body: string, blending: Blending, order: number): Mesh<PlaneGeometry, ShaderMaterial> {
  const m = new Mesh(
    QUAD,
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending,
      uniforms: { ...air, uColor: { value: new Color() }, uAlpha: { value: 1 }, uK: { value: 0 }, uR: { value: 1 } },
      vertexShader:
        'varying vec2 vP; varying vec2 vAt; void main() { vP = position.xy; vec4 w = modelMatrix * vec4(position, 1.0); vAt = w.xy; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `${AIR_GLSL}
varying vec2 vP; varying vec2 vAt; uniform float uAlpha, uK, uR; uniform vec3 uColor;
void main() { float r = length(vP); float a = 0.0; vec3 c = uColor; ${body}
  a = clamp(a, 0.0, 1.0) * uAlpha; if (a < 0.004) discard; gl_FragColor = vec4(c, a); }`,
    }),
  )
  m.renderOrder = order
  return m
}

export type Mark = ReturnType<typeof mark>

const soft = (reach: number) => `a *= smoothstep(0.0, ${reach.toFixed(1)}, clearance(vAt));`

export const glowMark = () => mark(`float k = max(0.0, 1.0 - r * r); a = k * k * k; ${soft(2.2)}`, AdditiveBlending, 4)

// uR = 世界半径：虚线段长与线宽按世界单位恒定，不随圈大小缩放
export const goalMark = () =>
  mark(
    /* glsl */ `
  float w = 0.17 / uR;
  float ang = atan(vP.y, vP.x) / 6.2831853 + uTime * 0.02;
  float n = floor(uR * 4.0);
  float dash = smoothstep(0.2, 0.26, abs(fract(ang * n) - 0.5) + 0.02);
  a = smoothstep(w, w * 0.45, abs(r - 1.0 + w)) * (1.0 - dash) * 0.95;
  float pulse = fract(uTime * 0.35);
  a += smoothstep(0.05, 0.0, abs(r - pulse)) * smoothstep(0.0, 0.2, pulse) * (1.0 - pulse) * 0.32 * uK;
  a += smoothstep(1.0, 0.35, r) * step(r, 1.0) * 0.05 + smoothstep(0.7, 1.0, r) * step(r, 1.0 - w) * 0.07;
  // 地底下的半圈够不着，淡去
  a *= mix(0.12, 1.0, smoothstep(-2.4, 0.2, clearance(vAt)));`,
    NormalBlending,
    12,
  )

export const beamMark = () =>
  mark(
    /* glsl */ `
  float x = abs(vP.x);
  float y = clamp(vP.y * 0.5 + 0.5, 0.0, 1.0);
  a = (smoothstep(1.0, 0.0, x) * 0.32 + smoothstep(0.3, 0.0, x) * 0.24) * (1.0 - y) * (1.0 - y) * (0.85 + 0.15 * sin(uTime * 2.0 + y * 9.0));
  ${soft(1.4)}`,
    AdditiveBlending,
    3,
  )

// uK = 进度 0..1：满圈即触发
export const pressMark = () =>
  mark(
    /* glsl */ `
  float ang = fract(0.25 - atan(vP.y, vP.x) / 6.2831853);
  float band = smoothstep(0.1, 0.05, abs(r - 0.86));
  a = band * (ang < uK ? 1.0 : 0.28) + smoothstep(0.8, 0.0, r) * 0.22;`,
    NormalBlending,
    28,
  )

export const hoverMark = () =>
  mark(
    /* glsl */ `
  float ang = atan(vP.y, vP.x) / 6.2831853 + uTime * 0.05;
  a = smoothstep(0.07, 0.03, abs(r - 0.9)) * step(0.4, fract(ang * 8.0)) * 0.75 + smoothstep(0.12, 0.06, r) * 0.8;`,
    NormalBlending,
    27,
  )
