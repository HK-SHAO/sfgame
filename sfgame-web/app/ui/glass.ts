import { noChange } from 'lit'
import { AsyncDirective } from 'lit/async-directive.js'
import { directive, PartType, type ElementPart, type PartInfo } from 'lit/directive.js'
import { PANE_FLOATS, PANE_MAX, type GlassSheet } from '../core/glass.ts'
import { Glide } from '../core/motion.ts'

export type GlassKind = 'panel' | 'float' | 'button' | 'accent' | 'hot' | 'cold' | 'thumb'

const DYE: Partial<Record<GlassKind, string>> = { accent: '--accent', thumb: '--accent', hot: '--hot', cold: '--cold' }
const PRESSABLE = new Set<GlassKind>(['button', 'accent'])
const PULL_MAX = 9

class Spring {
  x = 0
  v = 0
  step(to: number, omega: number, zeta: number, dt: number) {
    const d = this.x - to
    const wd = omega * Math.sqrt(1 - zeta * zeta)
    const b = (this.v + zeta * omega * d) / wd
    const e = Math.exp(-zeta * omega * dt)
    const c = Math.cos(wd * dt)
    const s = Math.sin(wd * dt)
    this.x = to + (d * c + b * s) * e
    this.v = e * wd * (b * c - d * s) - zeta * omega * (d * c + b * s) * e
  }
  get still() {
    return Math.abs(this.x) < 1e-3 && Math.abs(this.v) < 1e-2
  }
}

class Pane {
  kind: GlassKind = 'panel'
  readonly el: HTMLElement
  private style: CSSStyleDeclaration
  private hover = false
  private press: { x: number; y: number } | null = null
  private at = { x: 0, y: 0 }
  private pull = { x: 0, y: 0 }
  private sx = new Spring()
  private sy = new Spring()
  private px = new Spring()
  private py = new Spring()
  private light = new Glide()
  private lastX = Number.NaN
  private stretch = new Spring()
  private moved = false

  constructor(el: HTMLElement) {
    this.el = el
    this.style = getComputedStyle(el)
    el.addEventListener('pointerenter', (e) => (this.hover = e.pointerType === 'mouse'))
    el.addEventListener('pointerleave', () => (this.hover = false))
    el.addEventListener('pointerdown', (e) => {
      this.press = { x: e.clientX, y: e.clientY }
      this.at = { x: e.clientX, y: e.clientY }
      this.pull = { x: 0, y: 0 }
      window.addEventListener('pointermove', this.onMove)
      window.addEventListener('pointerup', this.onUp)
      window.addEventListener('pointercancel', this.onUp)
    })
  }

  private onMove = (e: PointerEvent) => {
    if (!this.press) return
    const band = (d: number) => Math.sign(d) * PULL_MAX * (1 - 1 / ((Math.abs(d) * 0.55) / PULL_MAX + 1))
    this.pull = { x: band(e.clientX - this.press.x), y: band(e.clientY - this.press.y) }
  }

  private onUp = () => {
    this.press = null
    this.release()
  }

  release() {
    window.removeEventListener('pointermove', this.onMove)
    window.removeEventListener('pointerup', this.onUp)
    window.removeEventListener('pointercancel', this.onUp)
  }

  write(out: Float32Array, o: number, ox: number, oy: number, dt: number, calm: boolean): boolean {
    const shown = this.level('--ui') * this.level('--shown') * this.level('--glass')
    if (shown < 0.004 || !this.el.isConnected) return false
    const pressing = this.press !== null
    if (PRESSABLE.has(this.kind) && !calm) this.swell(pressing, dt)
    this.light.step(pressing ? 1 : 0, dt, pressing ? 26 : 8)

    const r = this.el.getBoundingClientRect()
    if (r.width < 1 || r.height < 1) return false
    const zoom = r.width / Math.max(1, this.el.offsetWidth)
    let hw = r.width / 2
    let hh = r.height / 2
    const cx = r.left - ox + hw
    if (this.kind === 'thumb' && !calm) {
      const speed = Number.isNaN(this.lastX) || dt <= 0 ? 0 : Math.abs(cx - this.lastX) / dt
      this.stretch.step(Math.min(1, speed / 1400), 18, 0.6, dt)
      hw += this.stretch.x * 9
      hh += this.stretch.x * 3
    }
    this.lastX = cx
    const dye = DYE[this.kind]
    const [cr, cg, cb] = dye ? rgbOf(this.style.getPropertyValue(dye)) : [1, 1, 1]
    const radius = Math.min(parseFloat(this.style.borderTopLeftRadius) || 0, 1e4) * zoom
    out[o] = cx
    out[o + 1] = r.top - oy + r.height / 2
    out[o + 2] = hw
    out[o + 3] = hh
    out[o + 4] = Math.min(radius, hw, hh)
    out[o + 5] = shown
    out[o + 6] = dye ? 0.92 : 0
    out[o + 7] = this.kind === 'float' ? 1 : 0
    out[o + 8] = cr
    out[o + 9] = cg
    out[o + 10] = cb
    out[o + 11] = Math.min(150, Math.max(44, hh * (1.6 + 1.6 * (1 - this.light.value))))
    out[o + 12] = this.at.x - ox
    out[o + 13] = this.at.y - oy
    out[o + 14] = this.light.value * (dye ? 1.4 : 2.2)
    out[o + 15] = this.light.value * 0.22
    return true
  }

  private level(name: string): number {
    return Number(this.style.getPropertyValue(name) || 1)
  }

  private swell(pressing: boolean, dt: number) {
    const to = pressing ? 7 : this.hover ? 3 : 0
    this.sx.step(to, 17, 0.42, dt)
    this.sy.step(to, 12, 0.34, dt)
    this.px.step(pressing ? this.pull.x : 0, pressing ? 32 : 13, pressing ? 0.95 : 0.58, dt)
    this.py.step(pressing ? this.pull.y : 0, pressing ? 32 : 13, pressing ? 0.95 : 0.58, dt)
    const still = to === 0 && this.sx.still && this.sy.still && this.px.still && this.py.still
    if (still && !this.moved) return
    this.moved = !still
    const w = Math.max(this.el.offsetWidth, 1)
    const h = Math.max(this.el.offsetHeight, 1)
    this.el.style.scale = still ? '' : `${1 + this.sx.x / Math.max(w, 60)} ${1 + this.sy.x / Math.max(h, 60)}`
    this.el.style.translate = still ? '' : `${this.px.x}px ${this.py.x}px`
  }
}

const colors = new Map<string, [number, number, number]>()
const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!

function rgbOf(css: string): [number, number, number] {
  const m = /^rgb\((\d+),? (\d+),? (\d+)/.exec(css)
  if (m) return [Number(m[1]) / 255, Number(m[2]) / 255, Number(m[3]) / 255]
  let c = colors.get(css)
  if (!c) {
    probe.fillStyle = css
    probe.fillRect(0, 0, 1, 1)
    const d = probe.getImageData(0, 0, 1, 1).data
    c = [d[0] / 255, d[1] / 255, d[2] / 255]
    if (colors.size > 64) colors.clear()
    colors.set(css, c)
  }
  return c
}

const panes = new Set<Pane>()
const sheet: GlassSheet = { data: new Float32Array(PANE_MAX * PANE_FLOATS), count: 0, dim: 0 }
const root = getComputedStyle(document.documentElement)
let ordered: Pane[] = []
let stale = true

const depthOf = (el: Element) => {
  let n = 0
  for (let at: Node | null = el; at; at = at instanceof ShadowRoot ? at.host : (at.parentNode ?? null)) n++
  return n
}

export function collectGlass(origin: DOMRect, dt: number, calm: boolean): GlassSheet {
  if (stale) {
    ordered = [...panes].sort((a, b) => depthOf(a.el) - depthOf(b.el))
    stale = false
  }
  sheet.count = 0
  sheet.dim = 1 - Number(root.getPropertyValue('--ui') || 1)
  for (const p of ordered) {
    if (sheet.count === PANE_MAX) break
    if (p.write(sheet.data, sheet.count * PANE_FLOATS, origin.left, origin.top, dt, calm)) sheet.count++
  }
  return sheet
}

class GlassDirective extends AsyncDirective {
  private pane: Pane | null = null

  constructor(info: PartInfo) {
    super(info)
    if (info.type !== PartType.ELEMENT) throw new Error('glass() 只能用在元素上')
  }

  render(_kind: GlassKind) {
    return noChange
  }

  override update(part: ElementPart, [kind]: [GlassKind]) {
    this.pane ??= new Pane(part.element as HTMLElement)
    this.pane.kind = kind
    if (!panes.has(this.pane)) this.join()
    return noChange
  }

  private join() {
    panes.add(this.pane!)
    stale = true
  }

  protected override disconnected() {
    if (!this.pane) return
    this.pane.release()
    panes.delete(this.pane)
    stale = true
  }

  protected override reconnected() {
    if (this.pane) this.join()
  }
}

export const glass = directive(GlassDirective)
