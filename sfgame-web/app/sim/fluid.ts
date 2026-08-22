// 欧拉稳定流体（Jos Stam）：浮力 → MacCormack 二阶平流（半拉格朗日误差补偿，降耗散）→ 压强投影保持无散度；热源加热上升、投影抽走体积 → 周围补充流入涌现水平风。环境风不进步流水线：预烘焙位流基场（贴地绕流，顺坡爬升），采样时按强度线性叠加；数值内核在 moon/fluid.mbt（WASM 标量，f32 存储/f64 中间量），本模块只是门面与纯计算辅助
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
  // 地图外扩边距（世界单位，左/右/上等宽）：流体域大于地图，风与热可流出可见区；0 = 域即地图（测试）
  margin: number
}

// 流体公共面：质点/粒子/云/渲染按接口消费，不依赖 WASM 细节
export interface FluidLike {
  readonly nx: number
  readonly ny: number
  readonly cell: number
  clear(): void
  // 环境风强度与温度偏置：采样 = 模拟场 + 位流基场×强度；temp 在浮力/温度采样消费时叠加
  setAmbient(x: number, y: number, temp?: number): void
  // 固体掩码来自烘焙地形场（与飞机/粒子/渲染同源）
  setTerrain(terrain: { readonly mask: Uint8Array }): void
  addHeat(wx: number, wy: number, amount: number): void
  // 动量注入：以 (fx,fy) 方向在 radius 圆域内给速度场加 amount（调用方负责 dt 缩放）
  addForce(wx: number, wy: number, fx: number, fy: number, amount: number, radius: number): void
  sampleVelocity(wx: number, wy: number, out: Vec2): void
  sampleTemp(wx: number, wy: number): number
  step(dt: number): void
}

// 渲染零拷贝采样：与 moon/fluid.mbt sampleVelocity/sampleTemp 逐位同构（clamp [0, n-1.001]、双线性、
// 网格原点偏移 originX/Y（格）、环境风 = 基场×强度叠加）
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
    u[a] * w00 + u[b] * w10 + u[c] * w01 + u[d] * w11 +
    ambientX * (fxU[a] * w00 + fxU[b] * w10 + fxU[c] * w01 + fxU[d] * w11)
  out.y =
    v[a] * w00 + v[b] * w10 + v[c] * w01 + v[d] * w11 +
    ambientX * (fxV[a] * w00 + fxV[b] * w10 + fxV[c] * w01 + fxV[d] * w11) +
    ambientY
  // t 展开式不复用 w00..w11：镜像内核 bilinear4 的操作数顺序（sample_temp 与 tracers 的 SDF 物理采样共用），复用改结合律差 1 ulp 即破逐位契约
  return (
    t[a] * (1 - fx) * (1 - fy) +
    t[b] * fx * (1 - fy) +
    t[c] * (1 - fx) * fy +
    t[d] * fx * fy
  )
}

// 内核静态内存零运行期分配：内存在实例化时定型，视图生命周期内恒定，可安全缓存
export class WasmFluid implements FluidLike {
  readonly nx: number
  readonly ny: number
  readonly cell: number
  private ex: EngineHandle['ex']
  private engine: EngineHandle
  private solidView: Uint8Array
  // 采样热路径零拷贝字段视图（构造期建一次；内存静态定型，视图恒定）
  private u: Float32Array
  private v: Float32Array
  private t: Float32Array
  private fxU: Float32Array
  private fxV: Float32Array

  static create(cfg: FluidConfig, engine = createEngine()): WasmFluid | null {
    try {
      // 边距取整格：JS 采样用同一整数偏移（marginCells 单源，与地形场 origin 一致），保证与内核逐位同构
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
  }

  setAmbient(x: number, y: number, temp = 0) {
    this.ex.setAmbient(x, y, temp)
    // 引擎共享环境状态：渲染零拷贝采样据此叠加基场/温度着色（与 wasm 侧消费同语义）
    this.engine.ambient.x = x
    this.engine.ambient.y = y
    this.engine.ambient.t = temp
  }

  setTerrain(terrain: { readonly mask: Uint8Array }) {
    this.solidView.set(terrain.mask)
    this.ex.rebuildSolid()
  }

  addHeat(wx: number, wy: number, amount: number) {
    this.ex.addHeat(wx, wy, amount)
  }

  addForce(wx: number, wy: number, fx: number, fy: number, amount: number, radius: number) {
    this.ex.addForce(wx, wy, fx, fy, amount, radius)
  }

  // 零拷贝直读共享内存：与内核导出 sampleVelocity 逐位同构（bilinearSample），
  // 免掉每采样 3 次跨界调用（热路径：粒子/探针/飞机每 tick 四百余次采样）
  sampleVelocity(wx: number, wy: number, out: Vec2) {
    bilinearSample(
      this.u, this.v, this.t, this.fxU, this.fxV,
      this.nx, this.ny, this.cell,
      this.engine.origin.x, this.engine.origin.y,
      this.engine.ambient.x, this.engine.ambient.y,
      wx, wy, out,
    )
  }

  sampleTemp(wx: number, wy: number): number {
    return this.ex.sampleTemp(wx, wy)
  }

  step(dt: number) {
    this.ex.step(dt)
  }

  // 调试/测试直读内核场（内存无增长，视图恒定；与构造期缓存同视图）
  fieldViews(): { u: Float32Array; v: Float32Array; t: Float32Array; fxU: Float32Array; fxV: Float32Array } {
    return { u: this.u, v: this.v, t: this.t, fxU: this.fxU, fxV: this.fxV }
  }
}

// 唯一工厂：未加载 / 超容量（moon 编译期 max_nx×max_ny）一律显式抛错——无声退化等于带病启动；
// engine 可选：不传自建独立实例（测试/无头脚本隔离）
export function createFluid(cfg: FluidConfig, engine?: EngineHandle): WasmFluid {
  const f = WasmFluid.create(cfg, engine)
  if (!f) throw new Error('流体 WASM 内核不可用（未加载或网格超出编译容量）')
  return f
}
