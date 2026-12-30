// moon/tracers.mbt 的零拷贝视图
import type { EngineHandle } from '../wasm/engine.ts'
import type { Terrain } from './terrain.ts'
import type { WorldBounds } from './types.ts'

export const TRAIL_LEN = 24

export class Tracers {
  readonly count: number
  readonly trailLen: number
  x: Float32Array
  y: Float32Array
  life: Float32Array
  maxLife: Float32Array
  trailX: Float32Array
  trailY: Float32Array
  trailT: Float32Array
  trailN: Uint8Array

  private ex: EngineHandle['ex']
  private srcView: Float32Array
  private srcCap: number

  constructor(
    engine: EngineHandle,
    count: number,
    world: WorldBounds,
    terrain: Terrain,
    trailLen = TRAIL_LEN,
    margin = 0,
    seed: number,
  ) {
    const ex = engine.ex
    const buf = engine.memory.buffer
    const sdfCap = ex.tSdfCap()
    if (terrain.nx * terrain.ny > sdfCap) throw new Error('地形场超出示踪内核编译容量')
    new Float32Array(buf, ex.tSdfBuf(), sdfCap).set(terrain.field)
    const st = ex.tracersInit(
      count,
      trailLen,
      world.w,
      world.h,
      margin,
      terrain.nx,
      terrain.ny,
      terrain.cell,
      terrain.originX,
      terrain.originY,
      seed >>> 0,
    )
    if (st !== 0) throw new Error('Tracer capacity exceeded for count, trail length or terrain')

    this.ex = ex
    this.count = count
    this.trailLen = trailLen
    this.x = new Float32Array(buf, ex.tXBuf(), count)
    this.y = new Float32Array(buf, ex.tYBuf(), count)
    this.life = new Float32Array(buf, ex.tLifeBuf(), count)
    this.maxLife = new Float32Array(buf, ex.tMaxLifeBuf(), count)
    this.trailX = new Float32Array(buf, ex.tTrailXBuf(), count * trailLen)
    this.trailY = new Float32Array(buf, ex.tTrailYBuf(), count * trailLen)
    this.trailT = new Float32Array(buf, ex.tTrailTBuf(), count * trailLen)
    this.trailN = new Uint8Array(buf, ex.tTrailNBuf(), count)
    this.srcCap = ex.tSrcCap()
    this.srcView = new Float32Array(buf, ex.tSrcBuf(), this.srcCap * 2)
  }

  get time(): number {
    return this.ex.tTime()
  }

  envelope(i: number): number {
    const FADE_IN = 0.5
    const FADE_OUT = 0.7
    const age = this.maxLife[i] - this.life[i]
    const env = Math.min(1, age / FADE_IN, this.life[i] / FADE_OUT)
    return env < 0 ? 0 : env
  }

  step(dt: number, sources: ReadonlyArray<{ x: number; y: number }>) {
    const n = Math.min(sources.length, this.srcCap)
    for (let i = 0; i < n; i++) {
      this.srcView[i * 2] = sources[i].x
      this.srcView[i * 2 + 1] = sources[i].y
    }
    this.ex.tracersStep(dt, n)
  }
}
