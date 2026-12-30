// 流体与示踪共用一个实例；内存静态定型，视图可长期缓存

interface FluidExports {
  init(
    nx: number,
    ny: number,
    cell: number,
    buoyancy: number,
    tMax: number,
    sourceRadius: number,
    velDamping: number,
    tDamping: number,
    iterations: number,
    marginCells: number,
  ): number
  clear(): void
  setAmbient(x: number, y: number, temp: number): void
  rebuildSolid(): void
  addHeat(wx: number, wy: number, amount: number): void
  addForce(wx: number, wy: number, fx: number, fy: number, amount: number, radius: number): void
  step(dt: number): void
  sampleVelocity(wx: number, wy: number): void
  outX(): number
  outY(): number
  sampleTemp(wx: number, wy: number): number
  fieldU(): number
  fieldV(): number
  fieldT(): number
  solidBuf(): number
  fieldFxU(): number
  fieldFxV(): number
  fMaxNx(): number
  fMaxNy(): number
}

interface TracerExports {
  tracersInit(
    count: number,
    trailLen: number,
    worldW: number,
    worldH: number,
    margin: number,
    snx: number,
    sny: number,
    scell: number,
    sox: number,
    soy: number,
    seed: number,
  ): number
  tracersStep(dt: number, srcCount: number): void
  tTime(): number
  tXBuf(): number
  tYBuf(): number
  tLifeBuf(): number
  tMaxLifeBuf(): number
  tTrailXBuf(): number
  tTrailYBuf(): number
  tTrailTBuf(): number
  tTrailNBuf(): number
  tSdfBuf(): number
  tSdfCap(): number
  tSrcBuf(): number
  tSrcCap(): number
}

interface EngineExports extends FluidExports, TracerExports {
  memory: WebAssembly.Memory
}

// ambient.t 为环境温度偏置；origin 为地图在流体网格内的偏移（格）
export interface EngineHandle {
  readonly ex: EngineExports
  readonly memory: WebAssembly.Memory
  readonly ambient: { x: number; y: number; t: number }
  readonly origin: { x: number; y: number }
}

let wasmModule: WebAssembly.Module | null = null
let mainInstance: EngineHandle | null = null

export interface BootResult {
  ok: boolean
  error: string
}

const fail = (err: unknown): BootResult => ({
  ok: false,
  error: err instanceof Error ? err.message : String(err),
})

export function initEngine(bytes: ArrayBuffer | Uint8Array): BootResult {
  try {
    // 归一为独立 ArrayBuffer：兼容 Buffer/共享内存视图，且规避 TS BufferSource 窄化
    const buf = bytes instanceof Uint8Array ? bytes.slice().buffer : bytes
    wasmModule = new WebAssembly.Module(buf)
    return { ok: true, error: '' }
  } catch (err) {
    wasmModule = null
    return fail(err)
  }
}

export async function bootEngine(load: () => Promise<ArrayBuffer | Uint8Array>): Promise<BootResult> {
  if (typeof WebAssembly === 'undefined') return { ok: false, error: 'WebAssembly is unavailable' }
  try {
    const bytes = await load()
    const buf = bytes instanceof Uint8Array ? bytes.slice().buffer : bytes
    wasmModule = await WebAssembly.compile(buf)
    const inst = await WebAssembly.instantiate(wasmModule, {})
    const ex = inst.exports as unknown as EngineExports
    mainInstance = { ex, memory: ex.memory, ambient: { x: 0, y: 0, t: 0 }, origin: { x: 0, y: 0 } }
    return { ok: true, error: '' }
  } catch (err) {
    wasmModule = null
    mainInstance = null
    return fail(err)
  }
}

export function mainEngine(): EngineHandle {
  if (!mainInstance) throw new Error('Call bootEngine before accessing the main engine')
  return mainInstance
}

export function createEngine(): EngineHandle {
  if (!wasmModule) throw new Error('WASM module has not been loaded')
  try {
    const inst = new WebAssembly.Instance(wasmModule, {})
    const ex = inst.exports as unknown as EngineExports
    return { ex, memory: ex.memory, ambient: { x: 0, y: 0, t: 0 }, origin: { x: 0, y: 0 } }
  } catch (err) {
    throw new Error(`Cannot instantiate WASM module — ${err instanceof Error ? err.message : String(err)}`)
  }
}
