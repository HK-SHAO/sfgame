import { GameLoop } from '../core/loop.ts'
import { sfx } from '../core/sfx.ts'
import { bgm } from '../core/bgm.ts'
import { fb } from '../core/feedback.ts'
import { Governor } from '../core/governor.ts'
import { SimHost } from '../sim/sim-host.ts'
import type { FrameSnapshot, LevelView, SimCue, SimEvent, SourceView } from '../sim/worker-protocol.ts'
import type { PressVisual, SourceKind } from '../sim/types.ts'
import type { HudState, LevelDef, SourcePlacement } from '../game/types.ts'
import { GhostRecorder, sampleGhost, type GhostPath } from '../game/ghost.ts'
import { SOURCE_HIT_RADIUS } from '../game/simulation.ts'
import { Stage, type StageMode } from '../render/stage.ts'
import { GestureInput } from './input.ts'
import { collectGlass } from './glass.ts'
import type { PerfRecorder } from '../dev/devtools.ts'

export interface ControllerEvents {
  onHud(state: HudState): void
  onDeny(kind: SourceKind, clientX: number, clientY: number): void
  onSources(sources: SourcePlacement[]): void
  onStatus(time: number, extra: number): void
  onLost(): void
  onFatal(message: string): void
}

const LOST_RESTART_MS = 1100
const ATTRACT_REPLAY_MS = 4200
const RESIZE_SETTLE_MS = 60

export class GameController {
  private stage: Stage
  private sim = new SimHost()
  private loop: GameLoop
  private input: GestureInput
  private events: ControllerEvents
  private host: HTMLElement
  private ro: ResizeObserver
  private governor: Governor
  private press: PressVisual | null = null
  private snapshot: FrameSnapshot | null = null
  private view: LevelView | null = null
  private level: LevelDef | null = null
  private mode: StageMode = 'attract'
  private paused = false
  private rate = 1
  private tickMs = 0
  private lastDraw = 0
  private sizeKey = ''
  private timer = 0
  private resizeTimer = 0
  private recorder = new GhostRecorder()
  private ghost: GhostPath | null = null
  private started = false
  private calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  private opaque = window.matchMedia('(prefers-reduced-transparency: reduce), (prefers-contrast: more)')
  private homeInset = 0
  devTools: PerfRecorder | null = null

  constructor(canvas: HTMLCanvasElement, host: HTMLElement, events: ControllerEvents) {
    this.events = events
    this.host = host
    this.governor = new Governor(undefined, window.matchMedia('(pointer: coarse)').matches ? 1 : 0)
    this.stage = new Stage(canvas, this.calm)
    this.stage.setQuality(this.governor.quality)
    this.sim.onEvent = this.onSim
    this.loop = new GameLoop({
      advance: (n) => {
        if (this.view && !this.paused) this.sim.advance(n)
      },
      render: this.render,
    })
    this.input = new GestureInput(canvas, {
      toWorld: (x, y) => this.stage.toWorld(x, y),
      hitSource: (w) => this.hitSource(w.x, w.y),
      sourceGrabbed: (s) => {
        fb.grab()
        this.press = { kind: 'remove', x: s.x, y: s.y, start: performance.now(), sourceId: s.id }
      },
      sourceReleased: (s) => {
        this.press = null
        this.stage.removed(s.x, s.y)
        this.sim.send({ t: 'remove', id: s.id })
      },
      pressStarted: (w) => {
        this.press = { kind: 'place', source: this.input.kind, x: w.x, y: w.y, start: performance.now() }
      },
      place: (w, kind, cx, cy) => this.place(w.x, w.y, kind, cx, cy),
      pressCancelled: () => {
        this.press = null
      },
      denyAt: (kind, cx, cy) => this.deny(kind, cx, cy),
    })
    this.ro = new ResizeObserver(() => {
      if (this.sizeKey === '') return this.fit()
      clearTimeout(this.resizeTimer)
      this.resizeTimer = window.setTimeout(() => this.fit(), RESIZE_SETTLE_MS)
    })
    this.ro.observe(host)
    this.loop.start()
  }

  load(level: LevelDef, sources: SourcePlacement[], mode: StageMode, ghost: GhostPath | null) {
    clearTimeout(this.timer)
    this.level = level
    this.mode = mode
    this.view = null
    this.snapshot = null
    this.press = null
    this.ghost = ghost
    this.recorder.clear()
    this.stage.setGhost(null)
    this.setPaused(false)
    sfx.fadeOutWind()
    this.placeStage()
    this.sim.load(level.json, mode === 'play' && this.devTools !== null, sources)
  }

  setRate(rate: number) {
    this.rate = rate
    this.loop.setRate(rate)
  }

  restart() {
    clearTimeout(this.timer)
    this.press = null
    this.sim.send({ t: 'restart' })
  }

  resetAll() {
    this.sim.send({ t: 'sources', list: [] })
    this.restart()
  }

  togglePause() {
    if (this.snapshot?.phase === 'playing') this.sim.send({ t: 'pause', v: !this.paused })
  }

  applySources(list: SourcePlacement[]) {
    this.sim.send({ t: 'sources', list })
  }

  placeAtHover(kind: SourceKind) {
    this.input.placeAtHover(kind)
  }

  setKind(kind: SourceKind) {
    this.input.kind = kind
  }

  takeRecording(): GhostPath {
    return this.recorder.path()
  }

  setGhost(ghost: GhostPath | null) {
    this.ghost = ghost
  }

  private place(x: number, y: number, kind: SourceKind, clientX: number, clientY: number) {
    this.press = null
    this.sim.send({ t: 'place', x, y, kind, clientX, clientY })
  }

  private deny(kind: SourceKind, clientX: number, clientY: number) {
    fb.deny()
    this.events.onDeny(kind, clientX, clientY)
  }

  private hitSource(x: number, y: number): SourceView | null {
    let best: SourceView | null = null
    let nearest = SOURCE_HIT_RADIUS
    for (const s of this.snapshot?.sources ?? []) {
      const d = Math.hypot(s.x - x, s.y - y)
      if (d < nearest) {
        nearest = d
        best = s
      }
    }
    return best
  }

  private setPaused(v: boolean) {
    this.paused = v
    bgm.setPaused(v)
    if (v) sfx.fadeOutWind()
  }

  private fit() {
    const { width, height } = this.host.getBoundingClientRect()
    if (width < 2 || height < 2) return
    const dpr = Math.min(window.devicePixelRatio || 1, this.governor.quality.dpr)
    const key = `${width}x${height}@${dpr}`
    if (key === this.sizeKey) return
    this.sizeKey = key
    this.stage.resize(Math.round(width), Math.round(height), dpr)
    this.placeStage()
    this.governor.ease()
  }

  setInset(bottom: number) {
    this.homeInset = bottom
    this.placeStage()
  }

  private placeStage() {
    const { height } = this.host.getBoundingClientRect()
    this.stage.setInset(this.mode === 'play' || height < 2 ? 0 : Math.min(0.62, this.homeInset / height))
  }

  private render = (dt: number) => {
    if (!this.view || this.sizeKey === '') return
    const now = performance.now()
    const interval = now - this.lastDraw
    this.lastDraw = now
    const hover = this.mode === 'play' ? this.input.hoverPoint : null
    if (hover) this.stage.setLook((hover.x / window.innerWidth) * 2 - 1, 1 - (hover.y / window.innerHeight) * 2)
    this.updateGhost()
    this.stage.setGlass(
      collectGlass(this.host.getBoundingClientRect(), Math.min(0.05, interval / 1000), this.calm),
      this.opaque.matches ? 1 : 0,
    )
    this.stage.draw(dt, this.paused ? 0 : this.rate, this.press, hover ? this.stage.toWorld(hover.x, hover.y) : null)
    if (this.snapshot && this.mode === 'play') this.events.onStatus(this.snapshot.time, this.snapshot.extra)
    this.devTools?.record({
      tickMs: this.tickMs,
      drawMs: performance.now() - now,
      draws: this.stage.stats.draws,
      triangles: this.stage.stats.triangles,
      tier: this.governor.level,
      dpr: this.governor.quality.dpr,
    })
    this.tickMs = 0
    if (this.governor.record(interval)) {
      this.stage.setQuality(this.governor.quality)
      this.fit()
    }
  }

  private updateGhost() {
    const s = this.snapshot
    const at = this.ghost && s && s.phase === 'playing' ? sampleGhost(this.ghost, s.time) : null
    this.stage.setGhost(at && s && Math.hypot(at.x - s.plane.x, at.y - s.plane.y) > 2 ? at : null)
  }

  private onSim = (e: SimEvent) => {
    switch (e.t) {
      case 'ready':
        this.view = e.level
        this.stage.load(e.level, this.level!.id, this.level!.theme, this.mode)
        this.governor.ease()
        this.started = false
        break
      case 'frame': {
        this.tickMs += e.tickMs * e.steps
        const back = this.stage.setFrame(e.snapshot, e.steps, e.field, e.tracers)
        this.sim.recycle(...back)
        if (this.snapshot && e.snapshot.time < this.snapshot.time) this.recorder.clear()
        this.snapshot = e.snapshot
        if (e.snapshot.phase === 'playing') this.recorder.push(e.snapshot.time, e.snapshot.plane)
        if (this.mode === 'play' && !this.paused) this.playWind(e.snapshot, e.steps)
        for (const c of e.cues) this.onCue(c)
        if (!this.started) {
          this.started = true
          this.host.dispatchEvent(new CustomEvent('stageready', { bubbles: true, composed: true }))
        }
        break
      }
      case 'hud':
        if (e.state.paused !== this.paused) {
          this.setPaused(e.state.paused)
          fb.pause(this.paused)
        }
        if (this.mode === 'play') this.events.onHud(e.state)
        break
      case 'placed':
        this.stage.placed(e.x, e.y, e.kind === 'hot')
        if (e.kind === 'hot') fb.placeHot()
        else fb.placeCold()
        break
      case 'removed':
        fb.remove()
        break
      case 'deny':
        this.deny(e.kind, e.clientX, e.clientY)
        break
      case 'sources':
        if (this.mode === 'play') this.events.onSources(e.list)
        break
      case 'fatal':
        this.loop.stop()
        this.events.onFatal(e.message)
        break
    }
  }

  private playWind(s: FrameSnapshot, steps: number) {
    if (s.phase !== 'playing' || steps === 0) return
    sfx.updateWind(s.wind.field, s.wind.rel, steps / 60)
    sfx.setPlanePan(s.plane.x, this.view!.world.w)
  }

  private onCue(c: SimCue) {
    const view = this.view!
    const loud = this.mode === 'play'
    switch (c.k) {
      case 'goal': {
        const g = view.goals[c.i]
        this.stage.goal(g.x, g.anchorY - 2, c.won)
        if (c.won) sfx.fadeOutWind()
        if (loud) (c.won ? fb.win : fb.reward)()
        if (c.won && !loud) this.later(ATTRACT_REPLAY_MS)
        break
      }
      case 'feather': {
        const f = view.feathers[c.i]
        this.stage.feather(f.x, f.y)
        if (loud) fb.feather(c.n)
        break
      }
      case 'ring': {
        const r = view.rings[c.i]
        this.stage.ring(c.i, r.x, r.y, r.dir)
        if (loud) fb.ring()
        break
      }
      case 'pop':
        this.stage.popped(c.i)
        if (loud) fb.balloonPop()
        break
      case 'reveal':
        if (loud) fb.reveal()
        break
      case 'land':
        if (c.speed > 0.6) this.stage.landed(c.speed)
        if (loud) fb.land(c.speed)
        break
      case 'lost':
        if (loud) this.events.onLost()
        this.later(LOST_RESTART_MS)
        break
    }
  }

  private later(ms: number) {
    clearTimeout(this.timer)
    this.timer = window.setTimeout(() => this.restart(), ms)
  }
}
