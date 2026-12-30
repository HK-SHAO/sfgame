import { LONG_PRESS_MS, type SourceKind, type Vec2 } from '../sim/types.ts'
import type { SourceView } from '../sim/worker-protocol.ts'

const MOVE_SLOP_PX = 14

export interface GestureHandlers {
  toWorld(clientX: number, clientY: number): Vec2 | null
  hitSource(w: Vec2): SourceView | null
  sourceGrabbed(source: SourceView): void
  sourceReleased(source: SourceView): void
  pressStarted(w: Vec2): void
  place(w: Vec2, kind: SourceKind, clientX: number, clientY: number): void
  pressCancelled(): void
  denyAt(kind: SourceKind, clientX: number, clientY: number): void
}

interface PointerTrack {
  startClientX: number
  startClientY: number
  world: Vec2
  source: SourceView | null
  moved: boolean
  longFired: boolean
  timer: number
}

export class GestureInput {
  private el: HTMLElement
  private handlers: GestureHandlers
  private pointers = new Map<number, PointerTrack>()
  private hover: { x: number; y: number } | null = null
  kind: SourceKind = 'hot'
  private touchLongAt = 0

  constructor(el: HTMLElement, handlers: GestureHandlers) {
    this.el = el
    this.handlers = handlers
    el.addEventListener('pointerdown', this.onDown)
    el.addEventListener('pointermove', this.onMove)
    el.addEventListener('pointerup', this.onUp)
    el.addEventListener('pointercancel', this.onCancel)
    el.addEventListener('pointerenter', this.onEnter)
    el.addEventListener('pointerleave', this.onLeave)
    el.addEventListener('contextmenu', this.onContextMenu)
  }

  get hoverPoint(): { x: number; y: number } | null {
    return this.hover
  }

  placeAtHover(kind: SourceKind) {
    if (this.hover) this.placeAt(this.hover, kind)
  }

  private placeAt(c: { x: number; y: number }, kind: SourceKind) {
    const w = this.handlers.toWorld(c.x, c.y)
    if (!w) return this.handlers.denyAt(kind, c.x, c.y)
    const src = this.handlers.hitSource(w)
    if (src) this.handlers.sourceReleased(src)
    else this.handlers.place(w, kind, c.x, c.y)
  }

  private get other(): SourceKind {
    return this.kind === 'hot' ? 'cold' : 'hot'
  }

  private onContextMenu = (e: Event) => {
    e.preventDefault()
    const me = e as PointerEvent
    if (me.pointerType === 'touch' || (me.pointerType === undefined && Date.now() - this.touchLongAt < LONG_PRESS_MS))
      return
    this.placeAt({ x: me.clientX, y: me.clientY }, this.other)
  }

  private onDown = (e: PointerEvent) => {
    if (e.button !== 0) return
    const w = this.handlers.toWorld(e.clientX, e.clientY)
    if (!w) {
      this.handlers.denyAt(this.kind, e.clientX, e.clientY)
      return
    }
    try {
      this.el.setPointerCapture(e.pointerId)
    } catch {}
    const source = this.handlers.hitSource(w)
    const track: PointerTrack = {
      startClientX: e.clientX,
      startClientY: e.clientY,
      world: w,
      source,
      moved: false,
      longFired: false,
      timer: 0,
    }
    if (source) {
      this.handlers.sourceGrabbed(source)
    } else {
      this.handlers.pressStarted(w)
      track.timer = window.setTimeout(() => {
        track.longFired = true
        if (e.pointerType === 'touch') this.touchLongAt = Date.now()
        this.handlers.place(track.world, this.other, track.startClientX, track.startClientY)
        this.handlers.pressCancelled()
        this.pointers.delete(e.pointerId)
      }, LONG_PRESS_MS)
    }
    this.pointers.set(e.pointerId, track)
  }

  private onMove = (e: PointerEvent) => {
    this.trackHover(e)
    const track = this.pointers.get(e.pointerId)
    if (!track || track.moved) return
    const dx = e.clientX - track.startClientX
    const dy = e.clientY - track.startClientY
    if (dx * dx + dy * dy < MOVE_SLOP_PX * MOVE_SLOP_PX) return
    track.moved = true
    clearTimeout(track.timer)
    this.handlers.pressCancelled()
    this.pointers.delete(e.pointerId)
  }

  private onUp = (e: PointerEvent) => {
    const track = this.pointers.get(e.pointerId)
    if (!track) return
    this.pointers.delete(e.pointerId)
    clearTimeout(track.timer)
    if (track.longFired || track.moved) return
    if (track.source) {
      this.handlers.sourceReleased(track.source)
    } else {
      this.handlers.place(track.world, this.kind, e.clientX, e.clientY)
      this.handlers.pressCancelled()
    }
  }

  private onEnter = (e: PointerEvent) => {
    this.trackHover(e)
  }

  private trackHover(e: PointerEvent) {
    this.hover = e.pointerType === 'touch' ? null : { x: e.clientX, y: e.clientY }
  }

  private onLeave = () => {
    this.hover = null
  }

  private onCancel = (e: PointerEvent) => {
    const track = this.pointers.get(e.pointerId)
    if (!track) return
    this.pointers.delete(e.pointerId)
    clearTimeout(track.timer)
    this.handlers.pressCancelled()
  }
}
