// 地形网格（纯计算）：对烘焙 SDF 场做 marching squares，得到剖面帽 + 沿 z 挤出的侧壁。
// 等值线取自与物理相同的格心场，故 z=0 处的可见地表即碰撞面。场景坐标 y 向上（= −世界 y）
import { cellAnchor, type Terrain } from '../sim/terrain.ts'
import type { Vec2 } from '../sim/types.ts'
import { smoother } from '../core/motion.ts'
import { noise2 } from './noise.ts'

const FRONT_Z = 1.7
export const BACK_Z = -19
const LIP_DEPTH = 0.9
const LIP_INSET = 0.5
const LIP_STEPS = 6
// 唇边走超椭圆四分弧：两端曲率归零，从剖面平面 G² 地翻上草皮
const LIP = Array.from({ length: LIP_STEPS + 1 }, (_, k) => {
  const a = (k / LIP_STEPS) * (Math.PI / 2)
  return {
    inset: LIP_INSET * (1 - Math.pow(Math.sin(a), 2 / 2.6)),
    z: FRONT_Z - LIP_DEPTH * (1 - Math.pow(Math.cos(a), 2 / 2.6)),
  }
})
const ROWS = [0, -1.3, -2.8, -4.6, -6.8, -9.4, -12.4, -15.6, BACK_Z]
// 坡地背缘向下收圆，远处看不到薄片断口
const TAIL = [
  { z: BACK_Z - 1, drop: 1 },
  { z: BACK_Z - 1.8, drop: 3.4 },
  { z: BACK_Z - 2.2, drop: 14 },
]
// 网格外扩（世界单位）：域外为边缘值延展，与碰撞一致；越远列距越宽，横跨超宽屏与运镜而顶点不涨
const EXTEND_X = 60
const STRETCH = 0.045
const EXTEND_BOTTOM = 7
const EXTEND_TOP = 10
// 竖屏下方露出的地底：底行实体各拉一条长裙
const SKIRT = 110

export interface TerrainMesh {
  position: Float32Array
  // x = 入地深度（SDF 取反），y = 朝上程度 0..1，z = 1 剖面 / 0 侧壁
  info: Float32Array
  index: Uint32Array
  // 等值线点（世界坐标，y 向下）+ 单位外法向，供植被散布
  contour: { x: number; y: number; nx: number; ny: number }[]
}

// 地表在 z 深处的起伏：z=0 处值、斜率、曲率皆为 0（碰撞面不动），越往后越隆起，形成远景坡地
function lift(x: number, y: number, z: number, up: number): number {
  if (z >= 0) return 0
  const t = Math.min(1, z / BACK_Z)
  const n = noise2(x * 0.13 + 7.3, z * 0.17 + y * 0.05)
  return t * smoother(t * 3.2) * (up * (0.4 + 2.6 * n) + (1 - up) * (n - 0.5) * 2.2)
}

// 与网格逐排线性一致的地表高度：植被据此落地，不悬空也不陷入
export function backdropLift(x: number, y: number, z: number, up: number): number {
  for (let r = 0; r + 1 < ROWS.length; r++) {
    if (z < ROWS[r + 1]) continue
    const k = Math.max(0, (ROWS[r] - z) / (ROWS[r] - ROWS[r + 1]))
    return lift(x, y, ROWS[r], up) * (1 - k) + lift(x, y, ROWS[r + 1], up) * k
  }
  return lift(x, y, BACK_Z, up)
}

const SPAN = LIP.length + ROWS.length + TAIL.length - 1

export function buildTerrainMesh(t: Terrain, world: { w: number; h: number }): TerrainMesh {
  const { cell } = t
  const ext = Math.ceil(EXTEND_X / cell)
  const i0 = t.originX - ext
  const i1 = t.originX + Math.ceil(world.w / cell) + ext
  const j0 = t.originY - Math.ceil(EXTEND_TOP / cell)
  const j1 = t.originY + Math.ceil((world.h + EXTEND_BOTTOM) / cell)
  const nx = i1 - i0 + 1
  const ny = j1 - j0 + 1
  const X = (i: number) => {
    const x = cellAnchor(i + i0, t.originX, cell)
    const over = x < 0 ? x : Math.max(0, x - world.w)
    return x + Math.sign(over) * STRETCH * Math.max(0, Math.abs(over) - 14) ** 2
  }
  const Y = (j: number) => cellAnchor(j + j0, t.originY, cell)
  const at = (i: number, j: number) => {
    const ci = Math.min(t.nx - 1, Math.max(0, i + i0))
    const cj = Math.min(t.ny - 1, Math.max(0, j + j0))
    return t.field[ci + cj * t.nx]
  }

  const pos: number[] = []
  const info: number[] = []
  const index: number[] = []
  const contour: TerrainMesh['contour'] = []
  const n: Vec2 = { x: 0, y: 0 }
  const push = (x: number, y: number, z: number, depth: number, up: number, cap: number) => {
    pos.push(x, -y, z)
    info.push(depth, up, cap)
    return pos.length / 3 - 1
  }

  const nodeId = new Int32Array(nx * ny).fill(-1)
  const node = (i: number, j: number) => {
    const k = i + j * nx
    if (nodeId[k] >= 0) return nodeId[k]
    const x = X(i)
    const y = Y(j)
    t.normal(x, y, n)
    const depth = -at(i, j)
    // 离边不足唇宽的内点收进唇线以内，否则会戳出圆角
    const pull = Math.max(0, LIP_INSET + 0.04 - depth)
    nodeId[k] = push(
      x - n.x * pull,
      y - n.y * pull,
      FRONT_Z - 0.26 * smoother(depth / 3) * noise2(x * 0.3 + 3.1, y * 0.42),
      depth,
      Math.max(0, -n.y),
      1,
    )
    return nodeId[k]
  }

  // 边交点：剖面点与各排侧壁点一并生成；键 = 边（水平/竖直）
  const edgeId = new Int32Array(nx * ny * 2).fill(-1)
  const sideBase: number[] = []
  const outward: TerrainMesh['contour'] = []
  const edge = (i: number, j: number, vertical: boolean) => {
    const k = (i + j * nx) * 2 + (vertical ? 1 : 0)
    if (edgeId[k] >= 0) return edgeId[k]
    const a = at(i, j)
    const b = vertical ? at(i, j + 1) : at(i + 1, j)
    const f = a / (a - b)
    const x = vertical ? X(i) : X(i) + f * (X(i + 1) - X(i))
    const y = Y(j) + (vertical ? f * cell : 0)
    t.normal(x, y, n)
    const nX = n.x
    const nY = n.y
    const up = Math.max(0, -nY)
    const id = push(x - nX * LIP_INSET, y - nY * LIP_INSET, FRONT_Z, LIP_INSET, up, 1)
    // 侧壁自带一份唇边起点（同位不同属性，配色在此切换）
    for (const l of LIP) push(x - nX * l.inset, y - nY * l.inset, l.z, 0, up, 0)
    for (const z of ROWS) {
      const h = lift(x, y, z, up)
      push(x + nX * h, y + nY * h, z, 0, up, 0)
    }
    const back = lift(x, y, BACK_Z, up)
    for (const e of TAIL) push(x + nX * back, y + nY * back + e.drop * up, e.z, 0, up, 0)
    sideBase[id] = id + 1
    contour.push((outward[id] = { x, y, nx: nX, ny: nY }))
    edgeId[k] = id
    return id
  }

  const poly: number[] = []
  // 绕序按外法线统一：顶点法线由相邻面平均，绕序不一会互相抵消成黑斑
  const wall = (a: number, b: number) => {
    const u = outward[a]
    const flip = (pos[a * 3 + 1] - pos[b * 3 + 1]) * u.nx - (pos[b * 3] - pos[a * 3]) * u.ny < 0
    const p = sideBase[flip ? b : a]
    const q = sideBase[flip ? a : b]
    for (let r = 0; r < SPAN; r++) {
      index.push(p + r, q + r, p + r + 1, q + r, q + r + 1, p + r + 1)
    }
  }
  const fan = () => {
    for (let k = 1; k + 1 < poly.length; k++) index.push(poly[0], poly[k], poly[k + 1])
  }

  for (let j = 0; j < ny - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const s0 = at(i, j) <= 0
      const s1 = at(i + 1, j) <= 0
      const s2 = at(i + 1, j + 1) <= 0
      const s3 = at(i, j + 1) <= 0
      const c = (s0 ? 1 : 0) | (s1 ? 2 : 0) | (s2 ? 4 : 0) | (s3 ? 8 : 0)
      if (c === 0) continue
      poly.length = 0
      if (c === 15) {
        poly.push(node(i, j), node(i + 1, j), node(i + 1, j + 1), node(i, j + 1))
        // 对角线随机翻转：打散规则网格纹理，低多边形观感
        if (((i * 7 + j * 13) & 3) < 2) poly.push(poly.shift()!)
        fan()
        continue
      }
      const top = s0 !== s1 ? edge(i, j, false) : -1
      const right = s1 !== s2 ? edge(i + 1, j, true) : -1
      const bottom = s3 !== s2 ? edge(i, j + 1, false) : -1
      const left = s0 !== s3 ? edge(i, j, true) : -1
      if (c === 5 || c === 10) {
        // 鞍点一律拆成两角：与内核双线性场的"细颈断开"侧一致
        const pairs =
          c === 5
            ? [
                [node(i, j), top, left],
                [node(i + 1, j + 1), bottom, right],
              ]
            : [
                [node(i + 1, j), right, top],
                [node(i, j + 1), left, bottom],
              ]
        for (const [a, b, d] of pairs) {
          index.push(a, b, d)
          wall(b, d)
        }
        continue
      }
      if (s0) poly.push(node(i, j))
      if (top >= 0) poly.push(top)
      if (s1) poly.push(node(i + 1, j))
      if (right >= 0) poly.push(right)
      if (s2) poly.push(node(i + 1, j + 1))
      if (bottom >= 0) poly.push(bottom)
      if (s3) poly.push(node(i, j + 1))
      if (left >= 0) poly.push(left)
      fan()
      const cross = [top, right, bottom, left].filter((v) => v >= 0)
      wall(cross[0], cross[1])
    }
  }
  for (let i = 0; i < nx - 1; i++) {
    const j = ny - 1
    if (at(i, j) > 0 || at(i + 1, j) > 0) continue
    const low = [i, i + 1].map((k) => push(X(k), Y(j) + SKIRT, FRONT_Z, SKIRT, 0, 1))
    index.push(node(i, j), node(i + 1, j), low[1], node(i, j), low[1], low[0])
  }
  return { position: new Float32Array(pos), info: new Float32Array(info), index: new Uint32Array(index), contour }
}
