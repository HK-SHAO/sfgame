// 植被散布（纯计算）：沿朝上的等值线撒点，确定性种子。玩法平面（z≈0）前后留净空，不遮挡飞机与站点
import type { Terrain } from '../sim/terrain.ts'
import { backdropLift, BACK_Z, type TerrainMesh } from './terrain-mesh.ts'
import type { Flora } from './themes.ts'
import { rng } from './noise.ts'

export interface Plant {
  x: number
  y: number
  z: number
  scale: number
  rot: number
  tint: number
}

export interface ScatterResult {
  plants: Map<Flora, Plant[]>
  // 每株 5 个浮点：x, y, z, 高度, 朝向
  grass: Float32Array
}

// [占地半径, 株高]：互不相交的间距与头顶净空都按此核对
const BODY: Record<Flora, [number, number]> = {
  round: [1.75, 4.3],
  blossom: [1.85, 4.2],
  bush: [1.05, 1.2],
  pine: [1.35, 4.4],
  acacia: [2.1, 3.4],
  cactus: [1.1, 3.1],
  rock: [1.05, 0.9],
  crystal: [0.85, 2.6],
  mushroom: [1.15, 2],
  lolly: [1.1, 4.4],
  coral: [1.5, 3],
  spike: [0.8, 2.2],
}
const isSmall = (f: Flora) => BODY[f][1] < 2.7

export function scatter(
  mesh: TerrainMesh,
  t: Terrain,
  flora: [Flora, number][],
  tints: number,
  seed: number,
  keepOut: { x: number; r: number }[],
  grassMax: number,
): ScatterResult {
  const rand = rng(seed)
  const plants = new Map<Flora, Plant[]>()
  const total = flora.reduce((s, f) => s + f[1], 0)
  const pick = () => {
    let r = rand() * total
    for (const [f, w] of flora) if ((r -= w) <= 0) return f
    return flora[0][0]
  }
  const tops = mesh.contour.filter((c) => c.ny < -0.72)
  const grass: number[] = []
  const place = (c: TerrainMesh['contour'][number], z: number) => {
    const h = backdropLift(c.x, c.y, z, Math.max(0, -c.ny))
    return { x: c.x + c.nx * h, y: c.y + c.ny * h }
  }
  const taken: { x: number; z: number; y: number; r: number }[] = []
  for (const c of tops) {
    if (rand() < t.cell * 0.62) {
      let kind = pick()
      const scale = 0.75 + rand() * 0.6
      // 陡坡只长矮小植物；头顶有岩壁处按株高核对净空
      const clear = (f: Flora) =>
        t.sample(c.x, c.y - BODY[f][1] * scale) > BODY[f][0] * scale &&
        t.sample(c.x, c.y - BODY[f][1] * scale * 0.5) > BODY[f][1] * scale * 0.34
      if (!isSmall(kind) && (c.ny > -0.9 || !clear(kind))) kind = flora.find(([f]) => isSmall(f))?.[0] ?? 'rock'
      const r = BODY[kind][0] * scale
      const z = isSmall(kind) ? -2.2 - r - rand() * 11 : -4.6 - rand() * (-BACK_Z - 7)
      const p = place(c, z)
      const nearGoal = z > -8 && keepOut.some((k) => Math.abs(k.x - c.x) < k.r)
      if (
        !nearGoal &&
        clear(kind) &&
        !taken.some((o) => Math.hypot(o.x - p.x, o.z - z) < o.r + r && Math.abs(o.y - p.y) < 5)
      ) {
        taken.push({ x: p.x, y: p.y, z, r })
        const list = plants.get(kind) ?? []
        list.push({
          x: p.x,
          y: p.y + 0.12 + (1 + c.ny) * 0.8,
          z,
          scale,
          rot: rand() * Math.PI * 2,
          tint: Math.floor(rand() * tints),
        })
        plants.set(kind, list)
      }
    }
    const blades = Math.round(t.cell * 9)
    for (let k = 0; k < blades; k++) {
      const z = 0.75 - Math.pow(rand(), 1.4) * 14
      const x = (rand() - 0.5) * t.cell
      const p = place(c, z)
      const slope = c.ny < -0.05 ? -c.nx / c.ny : 0
      // 玩法平面附近的草压低，不埋住贴地滑行的飞机
      const tall = z > -1.5 ? 0.42 : 0.75
      grass.push(p.x + x, p.y + x * slope + 0.05, z, tall * (0.6 + rand() * 0.8), rand() * Math.PI)
    }
  }
  const n = grass.length / 5
  if (n <= grassMax) return { plants, grass: new Float32Array(grass) }
  const out = new Float32Array(grassMax * 5)
  for (let i = 0; i < grassMax; i++) {
    const j = Math.floor((i * n) / grassMax) * 5
    for (let k = 0; k < 5; k++) out[i * 5 + k] = grass[j + k]
  }
  return { plants, grass: out }
}
