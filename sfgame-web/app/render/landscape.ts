// 地表与植被：剖面岩层 + 草皮 + 实例化草木，全部随流体场摇摆
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  InstancedMesh,
  Mesh,
  Object3D,
  type IUniform,
  type Material,
} from 'three'
import type { Terrain } from '../sim/terrain.ts'
import { paintMaterial } from './air.ts'
import { FLORA } from './shapes.ts'
import type { Flora, Theme } from './themes.ts'
import { buildTerrainMesh } from './terrain-mesh.ts'
import { scatter } from './scatter.ts'

const color = (): IUniform<Color> => ({ value: new Color() })
const ground = { uGrassA: color(), uGrassB: color(), uRockA: color(), uRockB: color(), uRockC: color(), uDeep: color() }

const GROUND_VERTEX = 'attribute vec3 aInfo;\nvarying vec3 vInfo;'
const GROUND_FRAGMENT = /* glsl */ `
varying vec3 vInfo;
uniform vec3 uGrassA, uGrassB, uRockA, uRockB, uRockC, uDeep;`
const GROUND_COLOR = /* glsl */ `
float depth = vInfo.x;
float patches = vnoise(vWorld.xz * 0.33 + vWorld.y * 0.2);
vec3 turf = mix(uGrassB, uGrassA, smoothstep(0.25, 0.75, patches));
// 水平岩层：层号决定色相，层界带噪声起伏
float bed = vWorld.y * 0.62 + (vnoise(vWorld.xy * vec2(0.16, 0.3)) - 0.5) * 2.4;
float id = hash21(vec2(floor(bed), 3.0));
vec3 rock = id < 0.4 ? uRockA : id < 0.72 ? uRockB : uRockC;
rock = mix(rock, uRockA, 0.35) * (0.94 + 0.08 * smoothstep(0.0, 0.1, fract(bed)));
if (vInfo.z > 0.5) {
  // 越低越暗，只看高度：按离地距离算会在谷底下方留出一道竖直亮带
  rock = mix(rock, uDeep, 0.8 * smoothstep(uSea + 36.0, uSea - 6.0, vWorld.y));
  float fringe = 0.55 + 0.75 * abs(fract(vWorld.x * 0.55) - 0.5) + 0.5 * vnoise(vWorld.xy * 1.7);
  float lip = smoothstep(fringe + 0.05, fringe - 0.05, depth) * smoothstep(0.3, 0.46, vInfo.y);
  diffuseColor.rgb = mix(rock, turf * 0.93, lip);
} else {
  diffuseColor.rgb = mix(rock * 0.92, turf, smoothstep(0.42, 0.62, vInfo.y + (patches - 0.5) * 0.12));
}`

const tuft = () => {
  // 三片叶成簇，双面绕序；法线恒朝上
  const p: number[] = []
  const indices: number[] = []
  for (const [dx, lean, h] of [
    [-0.12, -0.16, 0.8],
    [0, 0.05, 1],
    [0.13, 0.2, 0.7],
  ]) {
    const a = [dx - 0.055, 0, 0]
    const b = [dx + 0.055, 0, 0]
    const t = [dx + lean, h, 0]
    const i = p.length / 3
    p.push(...a, ...b, ...t)
    indices.push(i, i + 1, i + 2, i + 1, i, i + 2)
  }
  const n = p.length / 3
  const g = new BufferGeometry()
  g.setIndex(indices)
  g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3))
  const up = new Float32Array(n * 3)
  const shade = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) {
    up[i * 3 + 1] = 1
    shade.fill(p[i * 3 + 1] > 0 ? 1.12 : 0.62, i * 3, i * 3 + 3)
  }
  g.setAttribute('normal', new BufferAttribute(up, 3))
  g.setAttribute('color', new BufferAttribute(shade, 3))
  g.setAttribute('aGlow', new BufferAttribute(new Float32Array(n), 1))
  return g
}

const TALL: Partial<Record<Flora, number>> = { rock: 0, spike: 0, crystal: 0.0006, cactus: 0.001 }

export class Landscape {
  readonly group = new Group()
  private groundMat = paintMaterial({
    plain: true,
    heat: true,
    uniforms: ground,
    vertexHead: GROUND_VERTEX,
    vertexBody: 'vInfo = aInfo;',
    fragmentHead: GROUND_FRAGMENT,
    fragmentColor: GROUND_COLOR,
  })
  private grassMat = paintMaterial({ single: true, heat: true, sway: 0.085 })
  private plantMats = new Map<number, Material>()
  private tuftGeometry = tuft()
  private floraGeometry = new Map<Flora, BufferGeometry>()
  private owned: BufferGeometry[] = []

  build(
    t: Terrain,
    world: { w: number; h: number },
    th: Theme,
    seed: number,
    goals: { x: number; r: number }[],
    grassMax: number,
  ) {
    this.clear()
    ground.uGrassA.value.set(th.grass[0])
    ground.uGrassB.value.set(th.grass[1])
    ground.uRockA.value.set(th.rock[0])
    ground.uRockB.value.set(th.rock[1])
    ground.uRockC.value.set(th.rock[2])
    ground.uDeep.value.set(th.deep)

    const mesh = buildTerrainMesh(t, world)
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(mesh.position, 3))
    g.setAttribute('aInfo', new BufferAttribute(mesh.info, 3))
    g.setIndex(new BufferAttribute(mesh.index, 1))
    g.computeVertexNormals()
    this.owned.push(g)
    const land = new Mesh(g, this.groundMat)
    land.castShadow = true
    land.receiveShadow = true
    land.frustumCulled = false
    this.group.add(land)

    const { plants, grass } = scatter(mesh, t, th.flora, th.floraTint.length, seed, goals, grassMax)
    const o = new Object3D()
    const tint = new Color()
    for (const [kind, list] of plants) {
      const inst = new InstancedMesh(this.flora(kind), this.plantMaterial(TALL[kind] ?? 0.005), list.length)
      list.forEach((p, i) => {
        o.position.set(p.x, -p.y, p.z)
        o.rotation.set(0, p.rot, 0)
        o.scale.setScalar(p.scale)
        o.updateMatrix()
        inst.setMatrixAt(i, o.matrix)
        inst.setColorAt(i, tint.set(th.floraTint[p.tint]))
      })
      inst.castShadow = true
      inst.receiveShadow = true
      inst.frustumCulled = false
      this.group.add(inst)
    }

    const n = grass.length / 5
    if (n > 0) {
      const inst = new InstancedMesh(this.tuftGeometry, this.grassMat, n)
      const a = new Color(th.blade)
      const b = new Color(th.grass[1])
      for (let i = 0; i < n; i++) {
        o.position.set(grass[i * 5], -grass[i * 5 + 1], grass[i * 5 + 2])
        o.rotation.set(0, (grass[i * 5 + 4] - Math.PI / 2) * 0.6, 0)
        o.scale.set(1, grass[i * 5 + 3], 1)
        o.updateMatrix()
        inst.setMatrixAt(i, o.matrix)
        inst.setColorAt(i, tint.copy(a).lerp(b, (i * 0.618) % 1))
      }
      inst.receiveShadow = true
      inst.frustumCulled = false
      this.group.add(inst)
    }
  }

  private flora(kind: Flora): BufferGeometry {
    let g = this.floraGeometry.get(kind)
    if (!g) this.floraGeometry.set(kind, (g = FLORA[kind]()))
    return g
  }

  private plantMaterial(sway: number): Material {
    let m = this.plantMats.get(sway)
    if (!m) this.plantMats.set(sway, (m = paintMaterial({ heat: true, sway })))
    return m
  }

  private clear() {
    for (const c of this.group.children) if (c instanceof InstancedMesh) c.dispose()
    this.group.clear()
    for (const g of this.owned) g.dispose()
    this.owned = []
  }
}
