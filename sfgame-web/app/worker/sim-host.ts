// 全应用一个 worker：换关只换 epoch，不重编 wasm
import type { LevelJson, SourcePlacement } from '../game/types.ts'
import { MAX_STEPS } from '../core/loop.ts'
import type { SimEvent, SimRequest } from './protocol.ts'

type Body<T> = T extends unknown ? Omit<T, 'epoch'> : never

export class SimHost {
  onEvent: (e: SimEvent) => void = () => {}
  private worker: Worker | null = null
  private epoch = 0
  private inflight = 0
  private recycled: ArrayBuffer[] = []

  preload() {
    // 与主线程建图重叠。若宿主禁止建线程，正式 load 会按当前 epoch 报错。
    try {
      this.ensure()
    } catch {
      return
    }
  }

  load(json: LevelJson, unlimited: boolean, sources: SourcePlacement[]) {
    this.epoch++
    this.inflight = 0
    this.recycled = []
    this.send({ t: 'load', json, unlimited, sources })
  }

  // worker 跟不上时丢步，操作延迟不随倍速增长
  advance(steps: number) {
    const n = Math.min(steps, MAX_STEPS - this.inflight)
    if (n <= 0) return
    this.inflight += n
    const recycle = this.recycled
    this.recycled = []
    this.send({ t: 'step', n, recycle }, recycle)
  }

  recycle(...bufs: ArrayBufferLike[]) {
    if (this.recycled.length < 8) this.recycled.push(...(bufs as ArrayBuffer[]))
  }

  send(msg: Body<SimRequest>, transfer: Transferable[] = []) {
    try {
      this.ensure().postMessage({ ...msg, epoch: this.epoch }, transfer)
    } catch (error) {
      this.fail(error instanceof Error ? error.message : String(error))
    }
  }

  private ensure(): Worker {
    if (this.worker) return this.worker
    // new Worker(new URL(…)) 必须内联字面量，Vite 才能静态识别并打包 worker
    const w = new Worker(new URL('./sim-worker.ts', import.meta.url), { type: 'module' })
    w.onmessage = (e: MessageEvent<SimEvent>) => {
      if (e.data.epoch !== this.epoch) return
      if (e.data.t === 'fatal') return this.fail(e.data.message)
      if (e.data.t === 'frame') this.inflight = Math.max(0, this.inflight - e.data.steps)
      this.onEvent(e.data)
    }
    w.onerror = (e) => {
      if (this.worker === w) this.fail(e.message || 'Simulation worker failed to start')
    }
    this.worker = w
    return w
  }

  dispose() {
    this.worker?.terminate()
    this.worker = null
  }

  private fail(message: string) {
    this.dispose()
    this.onEvent({ t: 'fatal', message, epoch: this.epoch })
  }
}
