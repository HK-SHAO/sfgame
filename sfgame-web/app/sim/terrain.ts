// 地形烘焙场：碰撞、流体掩码、示踪与可见地表都采样同一份
import type { Vec2 } from './types.ts'
import { clampGrid, worldToGrid } from './grid.ts'

export interface TerrainLike {
  sample(x: number, y: number): number
  normal(x: number, y: number, out: Vec2): void
}

export interface Terrain extends TerrainLike {
  readonly nx: number
  readonly ny: number
  readonly cell: number
  readonly originX: number
  readonly originY: number
  readonly field: Float32Array
  readonly mask: Uint8Array
}

// 流体域在地图外留边距，风与热流出后被吸收，不反弹
export const FLUID_MARGIN = 10

export interface TerrainDims {
  nx: number
  ny: number
  origin: number
}

export function terrainDims(world: { w: number; h: number }, cell: number, margin: number = FLUID_MARGIN): TerrainDims {
  return {
    nx: Math.round((world.w + 2 * margin) / cell),
    ny: Math.round((world.h + margin) / cell),
    origin: marginCells(margin, cell),
  }
}

export function marginCells(margin: number, cell: number): number {
  return Math.round(margin / cell)
}

// 格 (i,j) 格心的世界坐标：内核把 field[i,j] 当格心值，bake 与 surfaceY 共用此式才能与物理面逐位一致
export function cellAnchor(i: number, origin: number, cell: number): number {
  return (i - origin + 0.5) * cell
}

export function terrainFromField(field: Float32Array, dims: TerrainDims, cell: number): Terrain {
  const { nx, ny, origin } = dims
  const mask = new Uint8Array(nx * ny)
  for (let idx = 0; idx < nx * ny; idx++) {
    const i = idx % nx
    const j = (idx / nx) | 0
    mask[idx] = i === 0 || j === 0 || i === nx - 1 || j === ny - 1 || field[idx] <= 0 ? 1 : 0
  }
  const terrain: Terrain = { nx, ny, cell, originX: origin, originY: origin, field, mask, sample, normal }
  return terrain

  function sample(x: number, y: number): number {
    const gx = clampGrid(worldToGrid(x, cell, origin), nx)
    const gy = clampGrid(worldToGrid(y, cell, origin), ny)
    const i0 = Math.floor(gx)
    const j0 = Math.floor(gy)
    const fx = gx - i0
    const fy = gy - j0
    const a = i0 + j0 * nx
    return (
      field[a] * (1 - fx) * (1 - fy) +
      field[a + 1] * fx * (1 - fy) +
      field[a + nx] * (1 - fx) * fy +
      field[a + nx + 1] * fx * fy
    )
  }

  function normal(x: number, y: number, out: Vec2): void {
    const dx = sample(x + cell, y) - sample(x - cell, y)
    const dy = sample(x, y + cell) - sample(x, y - cell)
    const len = Math.sqrt(dx * dx + dy * dy)
    if (len < 1e-6) {
      out.x = 0
      out.y = -1
    } else {
      out.x = dx / len
      out.y = dy / len
    }
  }
}

export function bakeTerrain(
  sdf: (x: number, y: number) => number,
  world: { w: number; h: number },
  cell: number,
  margin: number,
): Terrain {
  const dims = terrainDims(world, cell, margin)
  const field = new Float32Array(dims.nx * dims.ny)
  for (let j = 0; j < dims.ny; j++) {
    const wy = cellAnchor(j, dims.origin, cell)
    for (let i = 0; i < dims.nx; i++) {
      field[i + j * dims.nx] = sdf(cellAnchor(i, dims.origin, cell), wy)
    }
  }
  return terrainFromField(field, dims, cell)
}

// 自顶向下的第一个表面；整列为空气则取世界底部
export function surfaceY(t: Terrain, x: number, worldH: number): number {
  const col = Math.round(clampGrid(worldToGrid(x, t.cell, t.originX), t.nx))
  for (let j = 1; j < t.ny; j++) {
    const idx = col + j * t.nx
    const v = t.field[idx]
    if (!Number.isFinite(v) || v > 0) continue
    const prev = t.field[idx - t.nx]
    const frac = prev > 0 ? prev / (prev - v) : 0
    return cellAnchor(j - 1 + frac, t.originY, t.cell)
  }
  return worldH
}

// 步长夹在半格内：SDF 在实体深处不是精确距离，整步会穿过薄山体
const SNAP_STEP = 0.5
const SNAP_ITERS = 128
export function projectOut(t: Terrain, x: number, y: number, clearance: number): { x: number; y: number } {
  const n = { x: 0, y: 0 }
  let px = x
  let py = y
  for (let k = 0; k < SNAP_ITERS; k++) {
    const d = t.sample(px, py)
    if (d >= clearance) break
    t.normal(px, py, n)
    const step = Math.min(clearance - d, t.cell * SNAP_STEP)
    px += n.x * step
    py += n.y * step
  }
  return { x: px, y: py }
}
