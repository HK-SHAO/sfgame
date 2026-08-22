import { GameLoop, MAX_TICKS_PER_FRAME, SIM_DT } from '../core/loop.ts'
import { sfx } from '../core/sfx.ts'
import { bgm } from '../core/bgm.ts'
import { fb } from '../core/feedback.ts'
import { governor } from '../core/governor.ts'
import { terrainFromField } from '../sim/terrain.ts'
import type { PressVisual, SourceKind } from '../sim/types.ts'
import type { HudState, LevelDef, Source, SourcePlacement } from '../game/types.ts'
import { GestureInput } from './input.ts'
import { Renderer, balloonColor, type RenderView } from '../render/render.ts'
import { createEngine, type EngineHandle } from '../wasm/engine.ts'
import type { PerfRecorder } from '../dev/devtools.ts'
import type { FrameSnapshot, SimEvent, SimRequest, SimViews } from '../sim/worker-protocol.ts'
import { SOURCE_HIT_RADIUS, TRACER_COUNT } from '../sim/worker-protocol.ts'

export interface ControllerEvents {
  onHud(state: HudState): void
  onDeny(kind: SourceKind, clientX: number, clientY: number): void
  onSources(sources: SourcePlacement[]): void
  onStatus(time: number, extra: number): void
  onFatal(message?: string): void
}

export class GameController {
  private renderer: Renderer
  private engine: EngineHandle
  private worker: Worker
  private loop: GameLoop
  private input: GestureInput
  private events: ControllerEvents
  private host: HTMLElement
  private ro: ResizeObserver | null = null
  private press: PressVisual | null = null
  private devTools: PerfRecorder | null = null
  private tickMs = 0
  private pendingTicks = 0
  private rate = 1
  private fitW = 0
  private fitH = 0
  private fitDpr = 0
  private ready = false
  private snapshot: FrameSnapshot | null = null
  private staticView: {
    world: { w: number; h: number }
    terrain: ReturnType<typeof terrainFromField>
    goals: RenderView['goals']
    fixedSources: RenderView['fixedSources']
    fans: RenderView['fans']
    views: SimViews | null
  } | null = null
  private paused = false
  private suppressSources = false
  private world: { w: number; h: number }

  constructor(
    canvas: HTMLCanvasElement,
    level: LevelDef,
    events: ControllerEvents,
    host?: HTMLElement,
    devTools?: PerfRecorder | null,
  ) {
    this.events = events
    this.host = host ?? canvas.parentElement ?? canvas
    this.world = level.world
    this.devTools = devTools ?? null
    this.engine = createEngine()
    this.renderer = new Renderer(
      canvas,
      this.engine,
      window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : undefined,
    )
    this.renderer.setWorld(level.world)
    this.worker = new Worker(new URL('../sim/sim-worker.ts', import.meta.url), { type: 'module' })
    this.worker.onmessage = this.onWorkerMessage
    this.worker.onerror = (e) => {
      console.error('模拟 worker 启动失败：', e.message)
      this.loop.stop()
      this.events.onFatal(e.message)
    }
    this.loop = new GameLoop({ tick: this.tick, render: this.render })
    this.input = new GestureInput(canvas, {
      toWorld: (cx, cy) => this.renderer.toWorld(cx, cy),
      hitSource: (w) => this.hitSource(w.x, w.y),
      sourceGrabbed: (s) => {
        fb.grab()
        this.press = {
          kind: 'remove',
          x: s.x,
          y: s.y,
          start: performance.now(),
          sourceId: s.id,
        }
      },
      sourceReleased: (s) => {
        this.press = null
        this.send({ t: 'remove', id: s.id })
      },
      pressStarted: (w) => {
        this.press = { kind: 'place', x: w.x, y: w.y, start: performance.now() }
      },
      longPressConfirmed: (w, cx, cy) => this.tryPlace(w.x, w.y, 'cold', cx, cy),
      tap: (w, cx, cy) => this.tryPlace(w.x, w.y, 'hot', cx, cy),
      pressCancelled: () => {
        this.press = null
      },
      secondaryTap: (w, cx, cy) => this.tryPlace(w.x, w.y, 'cold', cx, cy),
      denyAt: (kind, cx, cy) => this.deny(kind, cx, cy),
    })
    this.send({ t: 'load', json: level.json, unlimited: this.devTools !== null })
  }

  start() {
    if ('ResizeObserver' in window) {
      this.ro = new ResizeObserver(() => this.fit())
      this.ro.observe(this.host)
    }
    this.fit()
    this.loop.start()
  }

  get renderable(): boolean {
    return this.renderer.available
  }

  get failReason(): string {
    return this.renderer.failReason
  }

  setRate(rate: number) {
    this.rate = rate
    this.loop.setRate(rate)
  }

  destroy() {
    this.loop.stop()
    this.worker.terminate()
    this.worker.onmessage = null
    this.worker.onerror = null
    this.input.destroy()
    this.ro?.disconnect()
    this.ro = null
    sfx.fadeOutWind()
    bgm.setPaused(false)
    this.renderer.dispose()
  }

  restart() {
    this.send({ t: 'restart' })
    bgm.setPaused(false)
    this.press = null
  }

  resetAll() {
    this.send({ t: 'applySources', list: [] })
    this.send({ t: 'restart' })
    bgm.setPaused(false)
    this.press = null
  }

  togglePause() {
    this.send({ t: 'pause', v: !this.paused })
  }

  placeDigitDown(n: 1 | 2) {
    this.input.digitDown(n)
  }

  placeDigitUp(n: 1 | 2) {
    this.input.digitUp(n)
  }

  applySources(list: SourcePlacement[], silent = false) {
    this.suppressSources = silent
    this.send({ t: 'applySources', list })
  }

  private send(msg: SimRequest) {
    this.worker.postMessage(msg)
  }

  private pixelRatio(): number {
    return governor.pixelRatio(window.devicePixelRatio || 1)
  }

  private fit = () => {
    const rect = this.host.getBoundingClientRect()
    const w = Math.round(rect.width)
    const h = Math.round(rect.height)
    if (w === 0 || h === 0) return
    const dpr = this.pixelRatio()
    if (w === this.fitW && h === this.fitH && dpr === this.fitDpr) return
    this.fitW = w
    this.fitH = h
    this.fitDpr = dpr
    this.renderer.resize(w, h, dpr)
    this.render()
  }

  private deny(kind: SourceKind, clientX: number, clientY: number) {
    fb.deny()
    this.events.onDeny(kind, clientX, clientY)
  }

  private tryPlace(x: number, y: number, kind: SourceKind, clientX: number, clientY: number) {
    this.press = null
    this.send({ t: 'place', x, y, kind, clientX, clientY })
  }

  private hitSource(x: number, y: number): Source | null {
    const sources = this.snapshot?.sources
    if (!sources) return null
    let best: Source | null = null
    let bestDist = SOURCE_HIT_RADIUS
    for (const s of sources) {
      const dx = s.x - x
      const dy = s.y - y
      const d = Math.sqrt(dx * dx + dy * dy)
      if (d < bestDist) {
        bestDist = d
        best = s
      }
    }
    return best
  }

  private tick = (dt: number) => {
    if (!this.ready || this.pendingTicks >= MAX_TICKS_PER_FRAME) return
    this.pendingTicks++
    this.send({ t: 'tick', dt })
  }

  private render = () => {
    const t0 = performance.now()
    try {
      const snap = this.snapshot
      const st = this.staticView
      if (!snap || !st) {
        this.renderer.drawBoot(this.world)
        return
      }
      const view: RenderView = {
        ...st,
        time: snap.time,
        plane: snap.plane,
        sources: snap.sources,
        visited: snap.visited,
        balloons: snap.balloons,
        goalsRevealed: snap.goalsRevealed,
        clouds: snap.clouds,
        planeTrail: snap.planeTrail,
        ambient: snap.ambient,
      }
      this.renderer.draw({ view, press: this.press, now: performance.now() })
      this.events.onStatus(snap.time, snap.extra)
      this.devTools?.record({
        tickMs: this.tickMs,
        batchMs: performance.now() - t0,
        vertices: this.renderer.lastVertexCount,
        uploadBytes: this.renderer.lastUploadBytes,
        tracers: TRACER_COUNT,
        dpr: this.pixelRatio(),
      })
      const cost = performance.now() - t0
      this.tickMs = 0
      if (governor.record(cost, this.rate)) this.fit()
    } catch (err) {
      this.events.onFatal(err instanceof Error ? err.message : String(err))
      this.destroy()
    }
  }

  private onWorkerMessage = (e: MessageEvent<SimEvent>) => {
    const m = e.data
    switch (m.t) {
      case 'ready':
        this.onReady(m)
        break
      case 'frame':
        this.pendingTicks = Math.max(0, this.pendingTicks - 1)
        this.tickMs += m.snapshot.tickMs
        this.detectPops(m.snapshot)
        if (this.staticView) this.staticView.views = m.views
        this.snapshot = m.snapshot
        break
      case 'hud':
        this.onHud(m.state)
        break
      case 'phase':
        if (m.phase === 'won') sfx.fadeOutWind()
        break
      case 'visited':
        if (m.won) fb.win()
        else fb.reward()
        break
      case 'revealed':
        fb.reveal()
        break
      case 'placed':
        if (m.kind === 'hot') fb.placeHot()
        else fb.placeCold()
        break
      case 'removed':
        fb.remove()
        break
      case 'deny':
        this.deny(m.kind, m.clientX, m.clientY)
        break
      case 'wind':
        sfx.updateWind(m.field, m.rel, SIM_DT)
        sfx.setPlanePan(m.px, this.world.w)
        break
      case 'land':
        fb.land(m.intensity)
        break
      case 'sources':
        if (this.suppressSources) {
          this.suppressSources = false
          break
        }
        this.events.onSources(m.list)
        break
    }
  }

  // 气球爆检测：相邻帧快照 diff（alive true→false），掉帧连爆逐个命中；
  // restart 反向翻转（false→true）不触发，首帧无旧快照跳过
  private detectPops(snap: FrameSnapshot) {
    const prev = this.snapshot
    if (!prev || prev.balloons.length !== snap.balloons.length) return
    for (let i = 0; i < snap.balloons.length; i++) {
      const nb = snap.balloons[i]
      if (!nb.alive && prev.balloons[i].alive) {
        this.renderer.burst(nb.x, nb.y, nb.r, balloonColor(i))
        fb.balloonPop()
      }
    }
  }

  private onReady(m: Extract<SimEvent, { t: 'ready' }>) {
    const { nx, ny, cell, originX, field } = m.terrain
    this.staticView = {
      world: m.world,
      terrain: terrainFromField(field, { nx, ny, origin: originX }, cell),
      goals: m.goals,
      fixedSources: m.fixedSources,
      fans: m.fans,
      views: null,
    }
    this.ready = true
  }

  private onHud(state: HudState) {
    if (state.paused !== this.paused) {
      this.paused = state.paused
      if (this.paused) sfx.fadeOutWind()
      bgm.setPaused(this.paused)
      fb.pause(this.paused)
    }
    this.events.onHud(state)
  }
}
