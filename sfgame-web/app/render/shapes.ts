// 低多边形造型库：几何体合并为单一缓冲，颜色与自发光写进顶点，整类物体一次绘制
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  IcosahedronGeometry,
  Matrix4,
  OctahedronGeometry,
  SphereGeometry,
  TorusGeometry,
  Euler,
  Quaternion,
  Vector3,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { smoother } from '../core/motion.ts'
import type { Flora } from './themes.ts'

const c = new Color()

export function paint(g: BufferGeometry, color: number, glow = 0): BufferGeometry {
  const src = g.index ? g.toNonIndexed() : g
  const n = src.attributes.position.count
  const col = new Float32Array(n * 3)
  c.set(color)
  for (let i = 0; i < col.length; i += 3) {
    col[i] = c.r
    col[i + 1] = c.g
    col[i + 2] = c.b
  }
  src.setAttribute('color', new BufferAttribute(col, 3))
  src.setAttribute('aGlow', new BufferAttribute(new Float32Array(n).fill(glow), 1))
  src.deleteAttribute('uv')
  return src
}

// 折面感留给纸、石与冰晶：逐面法线
function facet(g: BufferGeometry): BufferGeometry {
  const f = g.index ? g.toNonIndexed() : g
  f.computeVertexNormals()
  return f
}

type Ball = [x: number, y: number, z: number, rx: number, ry?: number, rz?: number]

// 多球平滑并集的单一封闭曲面（C² 平滑最小值）：云与树冠由此成形，没有互相穿插的面片；法线取自距离场梯度
function blob(balls: Ball[], k: number, detail: number, low: number, high: number, glow = 0): BufferGeometry {
  const field = (x: number, y: number, z: number) => {
    let d = Infinity
    for (const [bx, by, bz, rx, ry = rx, rz = rx] of balls) {
      const e = (Math.hypot((x - bx) / rx, (y - by) / ry, (z - bz) / rz) - 1) * Math.min(rx, ry, rz)
      if (d === Infinity) {
        d = e
        continue
      }
      const h = Math.max(k - Math.abs(d - e), 0) / k
      d = Math.min(d, e) - (h * h * h * k) / 6
    }
    return d
  }
  const lo = new Vector3(Infinity, Infinity, Infinity)
  const hi = lo.clone().negate()
  for (const [x, y, z, rx, ry = rx, rz = rx] of balls) {
    lo.min(new Vector3(x - rx, y - ry, z - rz))
    hi.max(new Vector3(x + rx, y + ry, z + rz))
  }
  const mid = lo.clone().add(hi).multiplyScalar(0.5)
  const half = hi.clone().sub(lo).multiplyScalar(0.5)
  const reach = half.length() * 1.3
  const g = new IcosahedronGeometry(1, detail)
  const { position, normal } = g.attributes
  const n = position.count
  const col = new Float32Array(n * 3)
  const a = new Color(low)
  const b = new Color(high)
  const v = new Vector3()
  // 二十面体逐面展开，同一方向重复约六次：只解一次
  const seen = new Map<string, number>()
  const index = new Uint16Array(n)
  for (let i = 0; i < n; i++) {
    const key = `${Math.round(position.getX(i) * 1e4)},${Math.round(position.getY(i) * 1e4)},${Math.round(position.getZ(i) * 1e4)}`
    const j = seen.get(key)
    if (j !== undefined) {
      index[i] = j
      continue
    }
    const k = seen.size
    index[i] = k
    seen.set(key, k)
    v.fromBufferAttribute(position, i).multiply(half).normalize()
    let t = reach
    for (let s = 0; s < 60; s++) {
      const d = field(mid.x + v.x * t, mid.y + v.y * t, mid.z + v.z * t)
      if (d < 1e-3) break
      t -= d * 0.7
    }
    const x = mid.x + v.x * t
    const y = mid.y + v.y * t
    const z = mid.z + v.z * t
    position.setXYZ(k, x, y, z)
    const e = 0.02
    v.set(
      field(x + e, y, z) - field(x - e, y, z),
      field(x, y + e, z) - field(x, y - e, z),
      field(x, y, z + e) - field(x, y, z - e),
    ).normalize()
    normal.setXYZ(k, v.x, v.y, v.z)
    c.copy(a).lerp(b, smoother((y - lo.y) / (hi.y - lo.y)))
    col.set([c.r, c.g, c.b], k * 3)
  }
  const size = seen.size * 3
  g.setIndex(new BufferAttribute(index, 1))
  g.setAttribute('position', new BufferAttribute(position.array.slice(0, size), 3))
  g.setAttribute('normal', new BufferAttribute(normal.array.slice(0, size), 3))
  g.setAttribute('color', new BufferAttribute(col.slice(0, size), 3))
  g.setAttribute('aGlow', new BufferAttribute(new Float32Array(seen.size).fill(glow), 1))
  g.deleteAttribute('uv')
  return g
}

function put(
  g: BufferGeometry,
  x: number,
  y: number,
  z: number,
  sx = 1,
  sy = sx,
  sz = sx,
  rx = 0,
  ry = 0,
  rz = 0,
): BufferGeometry {
  return g.applyMatrix4(
    new Matrix4().compose(
      new Vector3(x, y, z),
      new Quaternion().setFromEuler(new Euler(rx, ry, rz)),
      new Vector3(sx, sy, sz),
    ),
  )
}

export function merge(list: BufferGeometry[]): BufferGeometry {
  if (list.some((g) => g.index)) {
    for (const g of list) {
      if (!g.index) g.setIndex(Array.from({ length: g.attributes.position.count }, (_, i) => i))
    }
  }
  const g = mergeGeometries(list)
  if (!g) throw new Error('Cannot merge geometry with mismatched attributes')
  return g
}

const ico = (d = 0) => new IcosahedronGeometry(1, d)
const cone = (r: number, h: number, s = 6) => new ConeGeometry(r, h, s)
const cyl = (a: number, b: number, h: number, s = 6) => new CylinderGeometry(a, b, h, s)
const TRUNK = 0x8a5f48

const LEAF = 5
const trunk = (a: number, b: number, h: number, lean = 0, color = TRUNK) =>
  paint(put(cyl(a, b, h, 9), -Math.sin(lean) * h * 0.4, h / 2, 0, 1, 1, 1, 0, 0, lean), color)
const gem = (
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  ry: number,
  rz: number,
  color: number,
  glow: number,
) => paint(facet(put(new OctahedronGeometry(1), x, y, z, w, h, w, 0, ry, rz)), color, glow)

export const FLORA: Record<Flora, () => BufferGeometry> = {
  round: () =>
    merge([
      trunk(0.16, 0.27, 2.2),
      blob(
        [
          [0, 2.75, 0, 1.3, 1.2, 1.25],
          [0.7, 3.2, 0.25, 0.85],
          [-0.74, 3.0, -0.2, 0.82],
          [-0.05, 3.75, 0, 0.78],
        ],
        0.55,
        LEAF,
        0x3f8f45,
        0x8fd563,
      ),
    ]),
  blossom: () =>
    merge([
      trunk(0.14, 0.26, 2.3, 0.1, 0x7a5048),
      blob(
        [
          [0.1, 2.9, 0, 1.35, 1, 1.2],
          [1.0, 3.1, 0.2, 0.8],
          [-0.88, 3.15, -0.1, 0.84],
          [0.1, 3.75, 0.05, 0.84],
        ],
        0.5,
        LEAF,
        0xff86ad,
        0xffd3e0,
      ),
    ]),
  bush: () =>
    merge([
      blob(
        [
          [0, 0.35, 0, 0.8, 0.62, 0.7],
          [0.6, 0.28, 0.1, 0.52],
        ],
        0.4,
        3,
        0x3f9448,
        0x8bd267,
      ),
      paint(put(ico(1), -0.2, 0.93, 0.36, 0.11), 0xfff0a0, 0.3),
      paint(put(ico(1), 0.55, 0.72, 0.42, 0.1), 0xffffff, 0.2),
    ]),
  pine: () =>
    merge([
      trunk(0.15, 0.22, 1, 0, 0x6b4c48),
      paint(facet(put(cone(1.3, 1.7, 9), 0, 1.5, 0)), 0x3f7f80),
      paint(facet(put(cone(1.02, 1.5, 9), 0, 2.5, 0, 1, 1, 1, 0, 0.5, 0)), 0x4c9191),
      paint(facet(put(cone(0.72, 1.4, 9), 0, 3.5, 0, 1, 1, 1, 0, 1, 0)), 0xf4faff),
    ]),
  acacia: () =>
    merge([
      trunk(0.12, 0.25, 2.7, 0.14, 0x6f4238),
      blob(
        [
          [-0.3, 2.85, 0, 1.75, 0.5, 1.4],
          [1.0, 3.0, 0.1, 1.05, 0.42, 0.9],
        ],
        0.5,
        LEAF,
        0xc96f22,
        0xf7b850,
      ),
    ]),
  cactus: () =>
    merge([
      blob(
        [
          [0, 0.5, 0, 0.38, 0.9, 0.38],
          [0, 1.2, 0, 0.36, 0.9, 0.36],
          [0, 2.1, 0, 0.36, 0.75, 0.36],
          [0.4, 1.25, 0, 0.42, 0.18, 0.2],
          [0.82, 1.3, 0, 0.2, 0.24, 0.2],
          [0.86, 1.75, 0, 0.2, 0.5, 0.2],
        ],
        0.3,
        LEAF,
        0x4a8552,
        0x7fc07a,
      ),
      paint(put(ico(1), 0, 2.9, 0.05, 0.2), 0xff6f91, 0.4),
    ]),
  rock: () =>
    merge([
      paint(facet(put(new DodecahedronGeometry(1), 0, 0.3, 0, 0.75, 0.6, 0.65, 0.3, 0.6, 0)), 0xa79a9c),
      paint(facet(put(new DodecahedronGeometry(1), 0.8, 0.12, 0.25, 0.3, 0.27, 0.3)), 0xbdb0b0),
    ]),
  crystal: () =>
    merge([
      gem(0, 1.1, 0, 0.42, 1.5, 0.3, 0.06, 0x7df3e6, 0.75),
      gem(0.62, 0.55, 0.12, 0.28, 0.95, 0, -0.5, 0xa6b8ff, 0.65),
      gem(-0.58, 0.45, 0.12, 0.24, 0.8, 0, 0.55, 0xe3a6ff, 0.65),
    ]),
  mushroom: () =>
    merge([
      paint(put(cyl(0.14, 0.22, 1.35, 10), 0, 0.65, 0), 0xe9dcf5),
      blob(
        [
          [0, 1.35, 0, 0.98, 0.5, 0.98],
          [0, 1.55, 0, 0.6, 0.42, 0.6],
        ],
        0.4,
        4,
        0xe0578f,
        0xff9cc4,
        0.5,
      ),
      paint(put(ico(1), 0.42, 1.82, 0.42, 0.12), 0xfff3c2, 0.9),
      paint(put(ico(1), -0.3, 1.86, 0.4, 0.1), 0xfff3c2, 0.9),
      paint(put(cyl(0.08, 0.12, 0.6, 8), 0.95, 0.3, 0.2), 0xe9dcf5),
      blob([[0.95, 0.62, 0.2, 0.36, 0.24, 0.36]], 0.1, 3, 0x5fb4ea, 0xa9e4ff, 0.7),
    ]),
  lolly: () =>
    merge([
      paint(put(cyl(0.09, 0.09, 2.7, 9), 0, 1.35, 0), 0xffffff),
      paint(put(new SphereGeometry(1, 24, 16), 0, 3.3, 0, 1.05, 1.05, 0.5), 0xff8fb6),
      paint(put(new TorusGeometry(0.55, 0.13, 8, 28), 0, 3.3, 0.4), 0xffffff),
      paint(put(new SphereGeometry(1, 12, 8), 0, 3.3, 0.45, 0.22), 0xffffff),
    ]),
  coral: () =>
    merge([
      paint(put(cyl(0.12, 0.3, 2.2, 9), 0, 1.1, 0), 0x5a4fb0, 0.1),
      paint(put(cyl(0.08, 0.14, 1.5, 8), 0.5, 1.9, 0, 1, 1, 1, 0, 0, -0.7), 0x5a4fb0, 0.1),
      paint(put(cyl(0.08, 0.14, 1.4, 8), -0.5, 1.7, 0.1, 1, 1, 1, 0, 0, 0.75), 0x5a4fb0, 0.1),
      paint(put(ico(3), 0, 2.5, 0, 0.5), 0x52ffd2, 0.9),
      paint(put(ico(3), 1.05, 2.55, 0, 0.36), 0x7be8ff, 0.9),
      paint(put(ico(3), -1.0, 2.3, 0.1, 0.32), 0xd58cff, 0.9),
    ]),
  spike: () =>
    merge([
      gem(0, 0.9, 0, 0.38, 1.35, 0.2, 0.12, 0xcdeeff, 0.18),
      gem(0.55, 0.45, 0.12, 0.26, 0.85, 0, -0.45, 0xa9d8f7, 0.18),
    ]),
}

// 纸飞机：真实折纸剖面（双翼 + 龙骨），机头 +x、上 +y、翼展 ±z
export function planeGeometry(accent: number): BufferGeometry {
  const nose = [1.95, 0, 0]
  const L = [-1.35, 0.34, 1.22]
  const R = [-1.35, 0.34, -1.22]
  const l = [-1.15, 0.12, 0.13]
  const r = [-1.15, 0.12, -0.13]
  const k = [-1.2, -0.58, 0]
  const Lt = [-1.35, 0.34, 0.95]
  const Rt = [-1.35, 0.34, -0.95]
  const tri = (pts: number[][], color: number, glow: number) => {
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array(pts.flat()), 3))
    g.computeVertexNormals()
    return paint(g, color, glow)
  }
  return merge([
    tri([nose, Lt, l], 0xffffff, 0.2),
    tri([nose, r, Rt], 0xf6f3ee, 0.16),
    tri([nose, L, Lt], accent, 0.22),
    tri([nose, Rt, R], accent, 0.22),
    tri([nose, l, k], 0xd9d5d2, 0.1),
    tri([nose, k, r], 0xc9c4c4, 0.1),
  ])
}

const face = (eye: number, blush: number, z: number) => [
  paint(put(new SphereGeometry(1, 8, 6), -0.34, 0.1, z, 0.12, 0.18, 0.07), eye),
  paint(put(new SphereGeometry(1, 8, 6), 0.34, 0.1, z, 0.12, 0.18, 0.07), eye),
  paint(put(new SphereGeometry(1, 6, 5), -0.3, 0.17, z + 0.06, 0.04), 0xffffff, 1),
  paint(put(new SphereGeometry(1, 6, 5), 0.38, 0.17, z + 0.06, 0.04), 0xffffff, 1),
  paint(put(new SphereGeometry(1, 8, 6), -0.58, -0.14, z - 0.14, 0.15, 0.09, 0.05), blush, 0.2),
  paint(put(new SphereGeometry(1, 8, 6), 0.58, -0.14, z - 0.14, 0.15, 0.09, 0.05), blush, 0.2),
  paint(put(new TorusGeometry(0.13, 0.035, 5, 8, Math.PI), 0, -0.1, z + 0.02, 1, 1, 1, 0, 0, Math.PI), eye),
]

// 太阳精灵 / 冰晶精灵：身体与旋转冠分开，冠可独立转动
export const sunBody = () => merge([paint(put(ico(3), 0, 0, 0, 1), 0xffa425, 0.22), ...face(0x4a2418, 0xff5c4a, 0.94)])
export const sunCrown = () =>
  merge(
    Array.from({ length: 9 }, (_, i) => {
      const a = (i / 9) * Math.PI * 2
      return paint(
        put(
          cone(0.24, 0.72, 5),
          Math.cos(a) * 1.52,
          Math.sin(a) * 1.52,
          0,
          1,
          i % 2 ? 0.75 : 1.1,
          0.8,
          0,
          0,
          a - Math.PI / 2,
        ),
        i % 2 ? 0xffc64a : 0xff7a2e,
        0.35,
      )
    }),
  )
export const iceBody = () =>
  merge([paint(facet(put(ico(1), 0, 0, 0, 1.02)), 0x8fd2ff, 0.12), ...face(0x1f3a6e, 0x86a8ff, 0.95)])
export const iceCrown = () =>
  merge(
    Array.from({ length: 6 }, (_, i) => {
      const a = (i / 6) * Math.PI * 2
      return paint(
        facet(
          put(
            new OctahedronGeometry(1),
            Math.cos(a) * 1.62,
            Math.sin(a) * 1.62,
            0,
            0.17,
            0.46,
            0.17,
            0,
            0,
            a - Math.PI / 2,
          ),
        ),
        i % 2 ? 0xe8f6ff : 0x5fb4ff,
        0.25,
      )
    }),
  )

export const campfire = () =>
  merge([
    paint(put(cyl(0.2, 0.2, 2.5, 6), 0, 0.2, 0, 1, 1, 1, 0, 0.5, Math.PI / 2), 0x6d4335),
    paint(put(cyl(0.2, 0.2, 2.5, 6), 0, 0.35, 0, 1, 1, 1, 0, -0.6, Math.PI / 2), 0x7d4f3c),
    ...Array.from({ length: 7 }, (_, i) =>
      paint(
        facet(
          put(new DodecahedronGeometry(1), Math.cos((i / 7) * 6.28) * 1.45, 0.08, Math.sin((i / 7) * 6.28) * 1.1, 0.32),
        ),
        0x9c8d8a,
      ),
    ),
  ])
export const flame = () =>
  merge([
    paint(put(cone(0.85, 2.3, 6), 0, 1.35, 0), 0xff6a26, 1.4),
    paint(put(cone(0.55, 1.6, 6), 0.1, 1.1, 0.35, 1, 1, 1, 0, 0.4, 0), 0xffb03a, 1.7),
    paint(put(cone(0.3, 0.95, 5), 0, 0.85, 0.65), 0xfff0a8, 2),
  ])
export const iceShrine = () =>
  merge([
    paint(facet(put(new OctahedronGeometry(1), 0, 0, 0, 0.72, 1.5, 0.72)), 0xbfeaff, 0.55),
    paint(facet(put(new OctahedronGeometry(1), 0.85, -0.4, 0.1, 0.42, 0.95, 0.42, 0, 0, -0.35)), 0x86c8ff, 0.5),
    paint(facet(put(new OctahedronGeometry(1), -0.85, -0.4, 0.1, 0.42, 0.95, 0.42, 0, 0, 0.35)), 0x86c8ff, 0.5),
  ])

export const fanHousing = () =>
  merge([
    paint(put(new TorusGeometry(1.75, 0.2, 12, 48), 0, 0, 0), 0xf7f2ea, 0.08),
    paint(put(new TorusGeometry(1.75, 0.09, 8, 48), 0, 0, 0.26), 0xff8a5c, 0.2),
    paint(put(cyl(0.34, 0.34, 0.7, 8), 0, 0, 0, 1, 1, 1, Math.PI / 2), 0x5d6b86),
    ...[0, 1, 2].map((i) =>
      paint(
        put(
          cyl(0.05, 0.05, 1.6, 4),
          Math.cos(i * 2.09) * 0.9,
          Math.sin(i * 2.09) * 0.9,
          -0.3,
          1,
          1,
          1,
          0,
          0,
          i * 2.09 - Math.PI / 2,
        ),
        0xb9c1cf,
      ),
    ),
  ])
export const fanBlades = () =>
  merge(
    [0, 1, 2, 3].map((i) => {
      const a = (i / 4) * Math.PI * 2
      return paint(
        put(ico(3), Math.cos(a) * 0.86, Math.sin(a) * 0.86, 0.05, 0.72, 0.34, 0.06, 0.45, 0, a),
        i % 2 ? 0x57c1c9 : 0x7fd9dc,
        0.05,
      )
    }),
  )

export const balloonBody = (color: number) =>
  merge([
    paint(put(new SphereGeometry(1, 32, 22), 0, 0, 0, 0.93, 1.08, 0.93), color, 0.16),
    paint(put(cone(0.16, 0.24, 6), 0, -1.14, 0), color),
    paint(put(new SphereGeometry(1, 8, 6), -0.34, 0.46, 0.72, 0.13, 0.24, 0.06, 0, 0, -0.5), 0xffffff, 0.8),
    paint(put(cyl(0.022, 0.022, 1.5, 4), 0, -1.95, 0), 0xffffff, 0.1),
  ])

// 一根微弯的羽毛：金色羽片两侧各有豁口，深色羽轴露出羽根。小尺寸下靠轮廓与羽轴辨认
export function featherGeometry(): BufferGeometry {
  const rows = 22
  const spine = (t: number) => [Math.sin(t * 2.2) * 0.34 - 0.16, t * 2.3 - 0.95, -Math.sin(t * 3) * 0.1]
  const width = (t: number, s: number) => {
    const nick = s > 0 ? Math.abs(t - 0.38) : Math.abs(t - 0.58)
    return Math.sin(Math.PI * t ** 0.7) ** 0.8 * 0.56 * (0.55 + 0.45 * Math.min(1, nick / 0.055))
  }
  const strip = (from: number, to: number, half: (t: number, s: number) => number, lift: number) => {
    const p: number[] = []
    const at = (i: number, s: number) => {
      const t = from + ((to - from) * i) / rows
      const [x, y, z] = spine(t)
      return [x + s * half(t, s), y + Math.abs(s) * half(t, s) * 0.45, z + lift - Math.abs(s) * half(t, s) * 0.3]
    }
    for (let i = 0; i < rows; i++)
      for (const s of [-1, 1])
        p.push(...at(i, 0), ...at(i + 1, 0), ...at(i + 1, s), ...at(i, 0), ...at(i + 1, s), ...at(i, s))
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3))
    return facet(g)
  }
  return merge([
    paint(strip(0, 1, width, 0), 0xffa012, 0.2),
    paint(
      strip(-0.2, 0.86, () => 0.055, 0.05),
      0x8a3f06,
      0.1,
    ),
    paint(
      strip(-0.2, 0.86, () => 0.055, -0.05),
      0x8a3f06,
      0.1,
    ),
  ])
}

export const ringGeometry = () =>
  merge([
    paint(put(new TorusGeometry(2.7, 0.2, 12, 64), 0, 0, 0), 0x6ff5ff, 1.1),
    ...Array.from({ length: 8 }, (_, i) => {
      const a = (i / 8) * Math.PI * 2
      return paint(
        facet(put(new OctahedronGeometry(1), Math.cos(a) * 2.7, Math.sin(a) * 2.7, 0, 0.32, 0.32, 0.5)),
        0xffffff,
        0.8,
      )
    }),
  ])

export const poleGeometry = () =>
  merge([
    paint(put(cyl(0.13, 0.17, 4.8, 7), 0, 2.4, 0), 0xf4e9da, 0.05),
    paint(put(ico(1), 0, 4.95, 0, 0.27), 0xffd257, 0.5),
    paint(put(cyl(0.5, 0.65, 0.3, 8), 0, 0.12, 0), 0xb9a692),
  ])

export const cloudGeometry = () =>
  blob(
    [
      [0, -0.06, 0, 1, 0.42, 0.62],
      [-1.0, -0.14, 0.06, 0.5, 0.34, 0.44],
      [1.08, -0.14, 0, 0.52, 0.34, 0.44],
      [0.36, 0.34, -0.04, 0.6, 0.56, 0.5],
      [-0.46, 0.2, 0.08, 0.5, 0.46, 0.46],
      [0.9, 0.1, 0.12, 0.38, 0.36, 0.36],
      [-0.05, 0.12, 0.34, 0.42, 0.36, 0.34],
    ],
    0.16,
    12,
    0xf0ecf4,
    0xffffff,
    0.12,
  )

// 悬空装置的落脚浮石：顶面草皮、底部收尖
export const isletGeometry = (rock: number, low: number, high: number) =>
  merge([
    paint(facet(put(cone(1.75, 2.3, 9), 0, -1.45, 0, 1, 1, 0.85, Math.PI, 0.3, 0)), rock),
    blob([[0, -0.28, 0, 1.85, 0.32, 1.55]], 0.1, 4, low, high),
  ])
export const postGeometry = () => paint(put(cyl(0.16, 0.22, 1, 10), 0, -0.5, 0), 0x8d95ab)
