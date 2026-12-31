import { NO_INSETS } from '../core/viewport.ts'
import { t } from './messages.ts'
import { LitElement, css, html, type PropertyValues } from 'lit'
import { customElement, property, query } from 'lit/decorators.js'
import type { SourceKind } from '../sim/types.ts'
import type { HudState, LevelDef, SourcePlacement } from '../game/types.ts'
import type { GhostPath } from '../game/ghost.ts'
import type { StageMode } from '../render/stage.ts'
import type { PerfRecorder } from '../core/perf.ts'
import { GameController } from './controller.ts'
import type { UnsupportedReason } from './unsupported.ts'
import { base } from './shared-styles.ts'

export interface UnsupportedDetail {
  reason: UnsupportedReason
  message: string
}

export interface DenyDetail {
  kind: SourceKind
}

@customElement('sf-game')
export class SfGame extends LitElement {
  @property({ attribute: false }) safe = NO_INSETS
  @property({ attribute: false }) level: LevelDef | null = null
  @property({ attribute: false }) sources: SourcePlacement[] = []
  @property({ attribute: false }) ghost: GhostPath | null = null
  @property({ attribute: false }) mode: StageMode = 'attract'
  @property({ attribute: false }) rate = 1
  @property({ attribute: false }) kind: SourceKind = 'hot'
  @property({ type: Number }) inset = 0
  @property({ attribute: false }) devTools: PerfRecorder | null = null

  @query('canvas') private canvas!: HTMLCanvasElement
  @query('.deny-ring') private denyRing!: HTMLDivElement

  private controller: GameController | null = null

  private emit<T>(type: string, detail: T) {
    this.dispatchEvent(new CustomEvent<T>(type, { detail }))
  }

  protected override firstUpdated() {
    try {
      this.controller = new GameController(this.canvas, this, {
        onHud: (s) => this.emit<HudState>('hudchange', s),
        onDeny: (kind, x, y) => {
          this.showDeny(x, y)
          this.emit<DenyDetail>('deny', { kind })
        },
        onSources: (s) => this.emit<SourcePlacement[]>('sourceschange', s),
        onTime: (s) => this.emit<number>('time', s),
        onLost: () => this.emit('lost', null),
        onFatal: (message) => this.emit<UnsupportedDetail>('unsupported', { reason: 'fatal', message }),
      })
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      this.emit<UnsupportedDetail>('unsupported', { reason: 'webgl', message })
    }
  }

  protected override updated(changed: PropertyValues<this>) {
    const c = this.controller
    if (!c) return
    c.devTools = this.devTools
    if (changed.has('safe')) c.setSafe(this.safe)
    if (changed.has('rate')) c.setRate(this.rate)
    if (changed.has('kind')) c.setKind(this.kind)
    if (changed.has('inset')) c.setInset(this.inset)
    if (this.level && (changed.has('level') || changed.has('mode') || changed.has('devTools'))) {
      c.load(this.level, this.sources, this.mode, this.ghost)
    } else if (changed.has('ghost')) {
      c.setGhost(this.ghost)
    }
  }

  override disconnectedCallback() {
    this.controller?.dispose()
    this.controller = null
    super.disconnectedCallback()
  }

  restart() {
    this.controller?.restart()
  }

  resetAll() {
    this.controller?.resetAll()
  }

  suspend() {
    this.controller?.suspend()
  }

  togglePause() {
    this.controller?.togglePause()
  }

  placeAtHover(kind: SourceKind) {
    this.controller?.placeAtHover(kind)
  }

  applySources(list: SourcePlacement[]) {
    this.controller?.applySources(list)
  }

  takeRecording(): GhostPath | undefined {
    return this.controller?.takeRecording()
  }

  private showDeny(clientX: number, clientY: number) {
    const host = this.getBoundingClientRect()
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    this.denyRing.style.left = `${clientX - host.left}px`
    this.denyRing.style.top = `${clientY - host.top}px`
    this.denyRing.animate(
      [
        { transform: 'translate(-50%, -50%) scale(0.35)', opacity: 0.95 },
        { transform: 'translate(-50%, -50%) scale(1.25)', opacity: 0 },
      ],
      { duration: 340, easing: 'cubic-bezier(0.2, 0.8, 0.4, 1)' },
    )
  }

  protected override render() {
    return html`
      <canvas class=${this.mode} role="img" aria-label=${this.mode === 'play' ? t.canvas : t.demo}></canvas>
      <div class="deny-ring" aria-hidden="true"></div>
    `
  }

  static styles = [
    base,
    css`
      :host {
        display: block;
        position: absolute;
        inset: 0;
      }

      canvas {
        width: 100%;
        height: 100%;
        display: block;
        touch-action: none;
        user-select: none;
        -webkit-user-select: none;
        -webkit-touch-callout: none;
      }

      canvas.play {
        cursor: crosshair;
      }

      canvas.attract {
        pointer-events: none;
      }

      .deny-ring {
        position: absolute;
        width: 3.25rem;
        height: 3.25rem;
        border-radius: 50%;
        border: 0.1875rem solid var(--hot);
        pointer-events: none;
        opacity: 0;
      }
    `,
  ]
}

declare global {
  interface HTMLElementTagNameMap {
    'sf-game': SfGame
  }
}
