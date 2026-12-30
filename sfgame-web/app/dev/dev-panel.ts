import { t } from '../ui/messages.ts'
import { LitElement, css, html } from 'lit'
import { customElement, property, query } from 'lit/decorators.js'
import { glass } from '../ui/glass.ts'
import { iconGear, iconNext } from '../ui/icons.ts'

const INERTIA_DAMP = 6
const INERTIA_ANIM = 'transform 360ms var(--glide)'

@customElement('sf-dev-panel')
export class SfDevPanel extends LitElement {
  @property({ type: Boolean, reflect: true }) expanded = !matchMedia('(max-height: 460px), (max-width: 700px)').matches
  private dragging = false
  private x = 0
  private y = 0
  private w = 0
  private h = 0
  private prevX = 0
  private prevY = 0
  private prevT = 0
  private vx = 0
  private vy = 0
  private pointerId = -1
  private ready = false
  private resizeObs: ResizeObserver | null = null

  @query('.panel') private panelEl!: HTMLDivElement

  static styles = css`
    :host {
      position: fixed;
      inset: 0;
      margin: var(--hud-clearance) calc(var(--s3) + var(--safe-r)) calc(6rem + var(--safe-b))
        calc(var(--s3) + var(--safe-l));
      z-index: 1;
      pointer-events: none;
      --dev-fg: var(--ink);
      --dev-hairline: var(--line);
      --dev-hover: var(--fill);
      --dev-input: var(--fill-2);
      --dev-accent-fg: #fff;
      --dev-accent-bg: var(--accent);
      --dev-error: var(--hot);
    }

    .panel {
      position: absolute;
      left: 0;
      top: 0;
      box-sizing: border-box;
      width: min(20rem, 100%);
      max-height: 100%;
      display: flex;
      flex-direction: column;
      gap: var(--s1);
      padding: var(--s1) var(--s2);
      border-radius: var(--r-group);
      color: var(--dev-fg);
      pointer-events: auto;
      user-select: none;
      will-change: transform;
    }

    .head {
      flex: none;
      display: flex;
      align-items: center;
      gap: var(--s2);
      min-height: var(--tap);
      box-sizing: border-box;
      padding: var(--s1);
      font-size: 0.8125rem;
      line-height: 1.5;
      cursor: grab;
      touch-action: none;
      -webkit-user-select: none;
      user-select: none;
    }

    .head svg {
      flex: none;
      width: 0.75rem;
      height: 0.75rem;
      opacity: 0.75;
    }

    .head button {
      display: grid;
      place-content: center;
      color: inherit;
      background: var(--fill);
      border: 0;
      border-radius: var(--r-pill);
      width: var(--tap);
      height: var(--tap);
      margin: calc(-1 * var(--s1)) 0 calc(-1 * var(--s1)) auto;
      cursor: pointer;
    }

    .head button svg {
      width: var(--t-md);
      height: var(--t-md);
      transition: transform 260ms var(--glide);
    }

    :host([expanded]) .head button svg {
      transform: rotate(90deg);
    }

    .body {
      min-height: 0;
      overflow-y: auto;
      scrollbar-width: thin;
      scrollbar-color: var(--line) transparent;
      overscroll-behavior: contain;
    }

    @media (prefers-reduced-motion: reduce) {
      .head button svg,
      .panel {
        transition: none !important;
      }
    }

    .head:active {
      cursor: grabbing;
    }

    .divider {
      flex: none;
      height: 1px;
      margin: 0.0625rem 0;
      background: var(--dev-hairline);
    }

    ::slotted(*) {
      flex: none;
    }
  `

  constructor() {
    super()
    this.addEventListener('pointerdown', this.onDown)
  }

  override connectedCallback() {
    super.connectedCallback()
    window.addEventListener('resize', this.onBoundsChange)
  }

  override disconnectedCallback() {
    this.endDrag()
    this.resizeObs?.disconnect()
    this.resizeObs = null
    window.removeEventListener('resize', this.onBoundsChange)
    super.disconnectedCallback()
  }

  protected override firstUpdated() {
    void this.updateComplete.then(() => {
      if (!this.isConnected) return
      const r = this.panelEl.getBoundingClientRect()
      this.w = r.width
      this.h = r.height
      this.x = 0
      this.y = 0
      this.applyTransform()
      this.ready = true
      this.resizeObs = new ResizeObserver(this.onBoundsChange)
      this.resizeObs.observe(this.panelEl)
      this.resizeObs.observe(this)
    })
  }

  protected override render() {
    return html`
      <div ${glass('panel')} class="panel">
        <div class="head">
          ${iconGear}
          <span>${t.panel}</span>
          <button aria-label=${t.panel} aria-expanded=${this.expanded} @click=${this.toggle}>${iconNext}</button>
        </div>
        <div class="body" ?hidden=${!this.expanded}>
          <div class="divider"></div>
          <slot></slot>
        </div>
      </div>
    `
  }

  private toggle = () => {
    this.expanded = !this.expanded
    this.dispatchEvent(new CustomEvent('expand', { detail: this.expanded }))
  }

  private onDown = (e: PointerEvent) => {
    if (e.button !== 0 || this.dragging) return
    const target = e.composedPath()[0] as Element | null
    if (!target?.closest('.head') || target.closest('button')) return
    this.panelEl.style.transition = 'none'
    const r = this.panelEl.getBoundingClientRect()
    this.dragging = true
    this.pointerId = e.pointerId
    this.w = r.width
    this.h = r.height
    this.prevX = e.clientX
    this.prevY = e.clientY
    this.prevT = e.timeStamp
    this.vx = this.vy = 0
    try {
      this.panelEl.setPointerCapture(e.pointerId)
    } catch {}
    window.addEventListener('pointermove', this.onMove)
    window.addEventListener('pointerup', this.onUp)
    window.addEventListener('pointercancel', this.endDrag)
  }

  private onMove = (e: PointerEvent) => {
    if (!this.dragging) return
    const dx = e.clientX - this.prevX
    const dy = e.clientY - this.prevY
    const dt = Math.max((e.timeStamp - this.prevT) / 1000, 1e-3)
    this.vx = dx / dt
    this.vy = dy / dt
    this.prevX = e.clientX
    this.prevY = e.clientY
    this.prevT = e.timeStamp
    this.x = Math.min(Math.max(this.x + dx, 0), this.clientWidth - this.w)
    this.y = Math.min(Math.max(this.y + dy, 0), this.clientHeight - this.h)
    this.applyTransform()
  }

  private endDrag = () => {
    if (!this.dragging) return
    this.dragging = false
    if (this.panelEl.hasPointerCapture(this.pointerId)) this.panelEl.releasePointerCapture(this.pointerId)
    window.removeEventListener('pointermove', this.onMove)
    window.removeEventListener('pointerup', this.onUp)
    window.removeEventListener('pointercancel', this.endDrag)
  }

  private onUp = () => {
    this.endDrag()
    const rx = this.clientWidth - this.w
    const ry = this.clientHeight - this.h
    const x = Math.min(Math.max(this.x + this.vx / INERTIA_DAMP, 0), rx)
    const y = Math.min(Math.max(this.y + this.vy / INERTIA_DAMP, 0), ry)
    if (x === this.x && y === this.y) return
    this.x = x
    this.y = y
    this.panelEl.style.transition = INERTIA_ANIM
    this.applyTransform()
  }

  private onBoundsChange = () => {
    if (this.dragging || !this.ready) return
    const r = this.panelEl.getBoundingClientRect()
    this.w = r.width
    this.h = r.height
    const x = Math.min(Math.max(this.x, 0), this.clientWidth - this.w)
    const y = Math.min(Math.max(this.y, 0), this.clientHeight - this.h)
    if (x === this.x && y === this.y) return
    this.x = x
    this.y = y
    this.panelEl.style.transition = 'none'
    this.applyTransform()
  }

  private applyTransform() {
    this.panelEl.style.transform = `translate(${this.x}px, ${this.y}px)`
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sf-dev-panel': SfDevPanel
  }
}
