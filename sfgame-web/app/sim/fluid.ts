// 流体门面。内核静态内存在实例化时定型，视图可长期缓存
import type { Vec2 } from './types.ts'
import { createEngine, type EngineHandle } from '../wasm/engine.ts'
import { clampGrid, worldToGrid } from './grid.ts'
import { marginCells } from './terrain.ts'

export interface FluidConfig {
  nx: number
  ny: number
  cell: number
  buoyancy: number
  tMax: number
  sourceRadius: number
  velDamping: number
  tDamping: number
  iterations: number
  margin: number
}

export interface FluidLike {
  readonly nx: number
  readonly ny: number
  readonly cell: number
  clear(): void
  setAmbient(x: number, y: number, temp?: number): void
  setTerrain(terrain: { readonly mask: Uint8Array }): void
  addHeat(wx: number, wy: number, amount: number): void
  addForce(wx: number, wy: number, fx: number, fy: number, amount: number, radius: number): void
  sampleVelocity(wx: number, wy: number, out: Vec2): void
  sampleTemp(wx: number, wy: number): number
  step(dt: number): void
}

// 与 moon/fluid.mbt 的采样逐位同构；免去每次采样的跨界调用
export function bilinearSample(
  u: Float32Array,
  v: Float32Array,
  t: Float32Array,
  fxU: Float32Array,
  fxV: Float32Array,
  nx: number,
  ny: number,
  cell: number,
  originX: number,
  originY: number,
  ambientX: number,
  ambientY: number,
  wx: number,
  wy: number,
  out: Vec2,
): number {
  let gx = clampGrid(worldToGrid(wx, cell, originX), nx)
  let gy = clampGrid(worldToGrid(wy, cell, originY), ny)
  const i0 = Math.floor(gx)
  const j0 = Math.floor(gy)
  const fx = gx - i0
  const fy = gy - j0
  const a = i0 + j0 * nx
  const b = a + 1
  const c = a + nx
  const d = c + 1
  const w00 = (1 - fx) * (1 - fy)
  const w10 = fx * (1 - fy)
  const w01 = (1 - fx) * fy
  const w11 = fx * fy
  out.x =
    u[a] * w00 +
    u[b] * w10 +
    u[c] * w01 +
    u[d] * w11 +
    ambientX * (fxU[a] * w00 + fxU[b] * w10 + fxU[c] * w01 + fxU[d] * w11)
  out.y =
    v[a] * w00 +
    v[b] * w10 +
    v[c] * w01 +
    v[d] * w11 +
    ambientX * (fxV[a] * w00 + fxV[b] * w10 + fxV[c] * w01 + fxV[d] * w11) +
    ambientY
  // 保持与内核相同的操作数顺序：换结合律会差 1 ulp
  return t[a] * (1 - fx) * (1 - fy) + t[b] * fx * (1 - fy) + t[c] * (1 - fx) * fy + t[d] * fx * fy
}

export class WasmFluid implements FluidLike {
  readonly nx: number
  readonly ny: number
  readonly cell: number
  private disturbed = false
  private ex: EngineHandle['ex']
  private engine: EngineHandle
  private solidView: Uint8Array
  private u: Float32Array
  private v: Float32Array
  private t: Float32Array
  private fxU: Float32Array
  private fxV: Float32Array

  static create(cfg: FluidConfig, engine = createEngine()): WasmFluid | null {
    try {
      // 取整格，与地形场 origin 一致
      const mc = marginCells(cfg.margin, cfg.cell)
      const st = engine.ex.init(
        cfg.nx,
        cfg.ny,
        cfg.cell,
        cfg.buoyancy,
        cfg.tMax,
        cfg.sourceRadius,
        cfg.velDamping,
        cfg.tDamping,
        cfg.iterations,
        mc,
      )
      if (st !== 0) return null
      engine.origin.x = mc
      engine.origin.y = mc
      return new WasmFluid(cfg, engine)
    } catch {
      return null
    }
  }

  private constructor(cfg: FluidConfig, engine: EngineHandle) {
    this.nx = cfg.nx
    this.ny = cfg.ny
    this.cell = cfg.cell
    this.engine = engine
    this.ex = engine.ex
    const buf = engine.memory.buffer
    const n = cfg.nx * cfg.ny
    this.u = new Float32Array(buf, engine.ex.fieldU(), n)
    this.v = new Float32Array(buf, engine.ex.fieldV(), n)
    this.t = new Float32Array(buf, engine.ex.fieldT(), n)
    this.fxU = new Float32Array(buf, engine.ex.fieldFxU(), n)
    this.fxV = new Float32Array(buf, engine.ex.fieldFxV(), n)
    this.solidView = new Uint8Array(buf, engine.ex.solidBuf(), cfg.nx * cfg.ny)
  }

  clear() {
    this.ex.clear()
    this.disturbed = false
  }

  setAmbient(x: number, y: number, temp = 0) {
    this.ex.setAmbient(x, y, temp)
    // 与 moon/fluid.mbt 的采样逐位同构；免去每次采样的跨界调用
    this.engine.ambient.x = x
    this.engine.ambient.y = y
    this.engine.ambient.t = temp
  }

  setTerrain(terrain: { readonly mask: Uint8Array }) {
    this.solidView.set(terrain.mask)
    this.ex.rebuildSolid()
  }

  addHeat(wx: number, wy: number, amount: number) {
    this.disturbed = true
    this.ex.addHeat(wx, wy, amount)
  }

  addForce(wx: number, wy: number, fx: number, fy: number, amount: number, radius: number) {
    this.disturbed = true
    this.ex.addForce(wx, wy, fx, fy, amount, radius)
  }

  sampleVelocity(wx: number, wy: number, out: Vec2) {
    bilinearSample(
      this.u,
      this.v,
      this.t,
      this.fxU,
      this.fxV,
      this.nx,
      this.ny,
      this.cell,
      this.engine.origin.x,
      this.engine.origin.y,
      this.engine.ambient.x,
      this.engine.ambient.y,
      wx,
      wy,
      out,
    )
  }

  sampleTemp(wx: number, wy: number): number {
    return this.ex.sampleTemp(wx, wy)
  }

  step(dt: number) {
    // 水平、竖直环境风在采样时叠加；零扰动是求解器的不动点。撤源后仍须演化到重开。
    if (!this.disturbed && this.engine.ambient.t === 0) return
    this.disturbed = true
    this.ex.step(dt)
  }

  fieldViews(): { u: Float32Array; v: Float32Array; t: Float32Array; fxU: Float32Array; fxV: Float32Array } {
    return { u: this.u, v: this.v, t: this.t, fxU: this.fxU, fxV: this.fxV }
  }
}

// 未加载或超容量即抛错，不带病启动
export function createFluid(cfg: FluidConfig, engine?: EngineHandle): WasmFluid {
  const f = WasmFluid.create(cfg, engine)
  if (!f) throw new Error('Fluid kernel is unavailable or grid capacity exceeded')
  return f
}
