import { LONG_PRESS_MS, type SourceKind, type Vec2 } from '../sim/types.ts'
import type { Source } from '../game/types.ts'
import { buttonKind } from '../core/input-kind.ts'

const MOVE_SLOP_PX = 14

export interface GestureHandlers {
  toWorld(clientX: number, clientY: number): Vec2 | null
  hitSource(w: Vec2): Source | null
  sourceGrabbed(source: Source): void
  sourceReleased(source: Source): void
  pressStarted(w: Vec2): void
  longPressConfirmed(w: Vec2, clientX: number, clientY: number): void
  tap(w: Vec2, clientX: number, clientY: number): void
  pressCancelled(): void
  secondaryTap(w: Vec2, clientX: number, clientY: number): void
  denyAt(kind: SourceKind, clientX: number, clientY: number): void
}

interface PointerTrack {
  startClientX: number
  startClientY: number
  world: Vec2
  source: Source | null
  moved: boolean
  longFired: boolean
  timer: number
}

export class GestureInput {
  private el: HTMLElement
  private handlers: GestureHandlers
  private pointers = new Map<number, PointerTrack>()
  private hover: { x: number; y: number } | null = null
  private keyTrack: PointerTrack | null = null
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
    window.addEventListener('blur', this.onWinBlur)
  }

  destroy() {
    const el = this.el
    el.removeEventListener('pointerdown', this.onDown)
    el.removeEventListener('pointermove', this.onMove)
    el.removeEventListener('pointerup', this.onUp)
    el.removeEventListener('pointercancel', this.onCancel)
    el.removeEventListener('pointerenter', this.onEnter)
    el.removeEventListener('pointerleave', this.onLeave)
    el.removeEventListener('contextmenu', this.onContextMenu)
    window.removeEventListener('blur', this.onWinBlur)
    for (const p of this.pointers.values()) clearTimeout(p.timer)
    this.pointers.clear()
  }

  digitDown(n: 1 | 2): void {
    const c = this.hover
    if (!c) return
    if (n === 2) {
      this.cancelKeyPress()
      this.secondaryAt(c)
      return
    }
    if (this.keyTrack) return
    const w = this.handlers.toWorld(c.x, c.y)
    if (!w) {
      this.handlers.denyAt('hot', c.x, c.y)
      return
    }
    const source = this.handlers.hitSource(w)
    const track: PointerTrack = {
      startClientX: c.x,
      startClientY: c.y,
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
        this.handlers.longPressConfirmed(track.world, track.startClientX, track.startClientY)
        this.handlers.pressCancelled()
        this.keyTrack = null
      }, LONG_PRESS_MS)
    }
    this.keyTrack = track
  }

  digitUp(n: 1 | 2): void {
    if (n !== 1) return
    const track = this.keyTrack
    if (!track) return
    this.keyTrack = null
    clearTimeout(track.timer)
    if (track.longFired) return
    if (track.source) {
      this.handlers.sourceReleased(track.source)
    } else {
      this.handlers.tap(track.world, track.startClientX, track.startClientY)
      this.handlers.pressCancelled()
    }
  }

  private secondaryAt(c: { x: number; y: number }) {
    const w = this.handlers.toWorld(c.x, c.y)
    if (!w) {
      this.handlers.denyAt('cold', c.x, c.y)
      return
    }
    const src = this.handlers.hitSource(w)
    if (src) this.handlers.sourceReleased(src)
    else this.handlers.secondaryTap(w, c.x, c.y)
  }

  private cancelKeyPress() {
    const track = this.keyTrack
    if (!track) return
    this.keyTrack = null
    clearTimeout(track.timer)
    this.handlers.pressCancelled()
  }

  private onWinBlur = () => this.cancelKeyPress()

  private onContextMenu = (e: Event) => {
    e.preventDefault()
    const me = e as PointerEvent
    if (me.pointerType === 'touch' || (me.pointerType === undefined && Date.now() - this.touchLongAt < LONG_PRESS_MS)) return
    this.secondaryAt({ x: me.clientX, y: me.clientY })
  }

  private onDown = (e: PointerEvent) => {
    if (buttonKind(e.button) !== 'hot') return
    const w = this.handlers.toWorld(e.clientX, e.clientY)
    if (!w) {
      this.handlers.denyAt('hot', e.clientX, e.clientY)
      return
    }
    try {
      this.el.setPointerCapture(e.pointerId)
    } catch {
    }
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
        this.handlers.longPressConfirmed(track.world, track.startClientX, track.startClientY)
        this.handlers.pressCancelled()
        this.pointers.delete(e.pointerId)
      }, LONG_PRESS_MS)
    }
    this.pointers.set(e.pointerId, track)
  }

  private onMove = (e: PointerEvent) => {
    this.hover = { x: e.clientX, y: e.clientY }
    if (this.keyTrack) {
      const kx = e.clientX - this.keyTrack.startClientX
      const ky = e.clientY - this.keyTrack.startClientY
      if (kx * kx + ky * ky >= MOVE_SLOP_PX * MOVE_SLOP_PX) this.cancelKeyPress()
    }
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
      this.handlers.tap(track.world, e.clientX, e.clientY)
      this.handlers.pressCancelled()
    }
  }

  private onEnter = (e: PointerEvent) => {
    this.hover = { x: e.clientX, y: e.clientY }
  }

  private onLeave = () => {
    this.hover = null
    this.cancelKeyPress()
  }

  private onCancel = (e: PointerEvent) => {
    const track = this.pointers.get(e.pointerId)
    if (!track) return
    this.pointers.delete(e.pointerId)
    clearTimeout(track.timer)
    this.handlers.pressCancelled()
  }
}
