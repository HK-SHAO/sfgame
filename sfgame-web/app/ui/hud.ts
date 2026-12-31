import { defaultDisplay } from './viewport.ts'
import { t } from './messages.ts'
import { LitElement, css, html, nothing } from 'lit'
import { customElement, property, query, state } from 'lit/decorators.js'
import type { HudState, LevelDef } from '../game/types.ts'
import type { SourceKind } from '../sim/types.ts'
import { fb } from '../core/feedback.ts'
import { formatTime } from '../game/timer.ts'
import { levelNo } from '../game/levels.ts'
import { base } from './shared-styles.ts'
import { glass } from './glass.ts'
import {
  iconExpand,
  iconShrink,
  iconRotate,
  iconFast,
  iconFeather,
  iconFlame,
  iconHelp,
  iconHome,
  iconMore,
  iconPause,
  iconPlay,
  iconReset,
  iconShare,
  iconSnow,
  iconSoundOff,
  iconSoundOn,
  iconStar,
  iconTrash,
} from './icons.ts'
import './help-sheet.ts'

const KINDS = [
  {
    kind: 'hot',
    get name() {
      return t.hot
    },
    icon: iconFlame,
  },
  {
    kind: 'cold',
    get name() {
      return t.cold
    },
    icon: iconSnow,
  },
] as const

const count = (n: number) => (n === Infinity ? '∞' : String(n))

@customElement('sf-flight-time')
class SfFlightTime extends LitElement {
  @property({ type: Number }) seconds = 0
  @property({ attribute: false }) par?: number

  protected override createRenderRoot() {
    return this
  }

  protected override render() {
    return html`<p class="time ${this.par !== undefined && this.seconds > this.par ? 'late' : ''}" title=${t.totalTime}>
      ${iconStar}<b>${formatTime(this.seconds)}</b>${this.par ? html`<small>/ ${formatTime(this.par)}</small>` : nothing}
    </p>`
  }
}

@customElement('sf-hud')
export class SfHud extends LitElement {
  @property({ attribute: false }) hud!: HudState
  @property({ attribute: false }) level!: LevelDef
  @property({ attribute: false }) kind: SourceKind = 'hot'
  @query('sf-flight-time', true) private clock?: SfFlightTime
  private elapsed = 0

  set time(value: number) {
    this.elapsed = value
    if (this.clock) this.clock.seconds = value
  }

  @property({ attribute: false }) display = defaultDisplay
  @property({ type: Boolean }) muted = false
  @property({ type: Number }) rate = 1
  @property({ type: Boolean, reflect: true }) menu = false
  @state() private help = false
  @query('.dock') private dock?: HTMLElement

  protected override willUpdate() {
    if (this.hud.phase === 'won') {
      this.menu = false
      this.help = false
    }
  }

  private send(type: string) {
    this.menu = false
    this.dispatchEvent(new Event(type))
  }

  private pick(kind: SourceKind) {
    if (kind === this.kind) return
    fb.uiClick()
    this.dispatchEvent(new CustomEvent<SourceKind>('kind', { detail: kind }))
  }

  closeMenu(): boolean {
    if (!this.menu) return false
    this.toggleMenu()
    this.renderRoot.querySelector<HTMLButtonElement>('[aria-haspopup="menu"]')?.focus({ preventScroll: true })
    return true
  }

  private toggleMenu = () => {
    fb.uiClick()
    this.menu = !this.menu
  }

  private openHelp = () => {
    fb.uiClick()
    this.menu = false
    this.help = true
  }

  deny(kind: SourceKind) {
    const el = this.dock?.querySelector<HTMLElement>(`.${kind}`)
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    el?.animate(
      {
        transform: [
          'none',
          'translateX(-0.375rem)',
          'translateX(0.375rem)',
          'translateX(-0.25rem)',
          'translateX(0.125rem)',
          'none',
        ],
      },
      { duration: 420, easing: 'ease-out' },
    )
  }

  protected override render() {
    const { hud, level } = this
    const no = levelNo(level.id)
    return html`
      <header>
        <div ${glass('float')} class="bar where">
          <button aria-label=${t.home} @click=${() => this.send('back')}>${iconHome}<span>${t.home}</span></button>
          <p>${no > 0 ? html`<small>${t.level(no)}</small>` : nothing}<b>${level.name}</b></p>
        </div>
        ${this.renderScore()}
        <div ${glass('float')} class="bar tools">
          <button @click=${() => this.send('speed')} aria-label=${t.rate(this.rate)}>
            <b class="rate">${iconFast}${this.rate}×</b><span>${t.speed}</span>
          </button>
          <button
            aria-label=${hud.paused ? t.resume : t.pause}
            class="pause"
            @click=${() => this.send('pause')}
            aria-pressed=${hud.paused}
          >
            ${hud.paused ? iconPlay : iconPause}<span>${hud.paused ? t.resume : t.pause}</span>
          </button>
          <button @click=${() => this.send('restart')} aria-label=${t.restart}>
            ${iconReset}<span>${t.retry}</span>
          </button>
          <button @click=${this.toggleMenu} aria-expanded=${this.menu} aria-haspopup="menu" aria-label=${t.more}>
            ${iconMore}<span>${t.more}</span>
          </button>
        </div>
      </header>
      ${this.renderDock()} ${this.renderMenu()}
      ${
        this.help
          ? html`<sf-help-sheet
              .hot=${hud.hotLeft === Infinity || level.budget.hot > 0}
              .cold=${hud.coldLeft === Infinity || level.budget.cold > 0}
              @close=${() => (this.help = false)}
            ></sf-help-sheet>`
          : nothing
      }
    `
  }

  private renderScore() {
    const { par, feathers } = this.level
    const all = this.hud.feathers >= feathers.length
    return html`
      <div ${glass('float')} class="bar score">
        <sf-flight-time .par=${par} .seconds=${this.elapsed}></sf-flight-time>
        ${
          feathers.length > 0
            ? html`<p
                class="feathers ${all ? 'all' : ''}"
                aria-label="${t.feathers} ${this.hud.feathers} / ${feathers.length}"
              >
                ${iconFeather}<b>${this.hud.feathers}</b><small>/ ${feathers.length}</small>
              </p>`
            : nothing
        }
      </div>
    `
  }

  private renderMenu() {
    return html`
      <div class="away" ?hidden=${!this.menu} @click=${this.toggleMenu}></div>
      <div ${glass('panel')} class="menu" role="menu" ?inert=${!this.menu}>
        <button role="menuitem" @click=${this.openHelp}>${iconHelp}${t.howTo}</button>
        <button role="menuitem" @click=${() => this.dispatchEvent(new Event('sound'))}>
          ${this.muted ? iconSoundOn : iconSoundOff}${this.muted ? t.unmute : t.mute}
        </button>
        ${
          this.display.canExpand
            ? html`<button role="menuitem" @click=${() => this.send('expand')}>
                ${this.display.fullscreen ? iconShrink : iconExpand}${this.display.fullscreen ? t.shrink : t.expand}
              </button>`
            : nothing
        }
        ${
          this.display.canRotate
            ? html`<button role="menuitem" @click=${() => this.send('rotate')}>
                ${iconRotate}${this.display.landscapeLock ? t.autoRotate : t.rotate}
              </button>`
            : nothing
        }
        <button role="menuitem" @click=${() => this.send('share')}>${iconShare}${t.shareLayout}</button>
        <button role="menuitem" @click=${() => this.send('fullreset')} ?disabled=${this.hud.sources === 0}>
          ${iconTrash}${t.clear}
        </button>
      </div>
    `
  }

  private renderDock() {
    const { budget } = this.level
    const kinds = KINDS.filter((k) => budget[k.kind] > 0 || this.hud.hotLeft === Infinity)
    if (kinds.length === 0) return nothing
    const left = { hot: this.hud.hotLeft, cold: this.hud.coldLeft }
    const at = Math.max(
      0,
      kinds.findIndex((k) => k.kind === this.kind),
    )
    return html`
      <div
        ${glass('float')}
        class="dock is-${kinds[at].kind}"
        role="radiogroup"
        aria-label=${t.choose}
        style=${`--at: ${at}; --n: ${kinds.length}`}
      >
        <i ${glass('thumb')} class="thumb"></i>
        ${kinds.map(
          (k, i) => html`
            <button
              class="${k.kind} ${left[k.kind] === 0 ? 'empty' : ''}"
              role="radio"
              aria-checked=${i === at}
              aria-label=${t.left(k.name, count(left[k.kind]))}
              @click=${() => this.pick(k.kind)}
            >
              ${k.icon}<span>${k.name}</span><b>${count(left[k.kind])}</b>
            </button>
          `,
        )}
      </div>
    `
  }

  static styles = [
    base,
    css`
      :host {
        position: absolute;
        inset: 0;
        z-index: 3;
        pointer-events: none;
      }

      :host {
        transition:
          opacity 420ms var(--ease),
          --glass 420ms var(--ease);
      }

      :host([inert]) {
        --glass: 0;
        opacity: 0;
      }

      header,
      .dock {
        opacity: var(--ui);
      }

      :host([inert]) * {
        pointer-events: none !important;
      }

      sf-dev-panel {
        opacity: calc(var(--ui) * var(--glass));
        transition: --glass 280ms var(--ease);
      }

      :host([menu]) sf-dev-panel {
        --glass: 0;
      }

      .bar,
      .dock,
      .menu,
      .away {
        pointer-events: auto;
      }

      header {
        display: grid;
        grid-template-columns: 1fr auto 1fr;
        align-items: start;
        gap: var(--s3);
        padding: calc(var(--s3) + var(--safe-t)) calc(var(--s3) + var(--safe-r)) 0 calc(var(--s3) + var(--safe-l));
      }

      .bar {
        display: flex;
        align-items: center;
        min-height: var(--hud-height);
        padding: 0 var(--s1);
        border-radius: 1.75rem;
      }

      .where {
        min-width: 0;
        max-width: 100%;
        justify-self: start;
      }

      .tools {
        justify-self: end;
      }

      .bar button {
        display: grid;
        place-content: center;
        justify-items: center;
        gap: 0.125rem;
        min-width: 3.375rem;
        min-height: var(--hud-height);
        border-radius: 1.5rem;
        transition: opacity 260ms var(--ease);
      }

      .bar button > * {
        pointer-events: none;
      }

      .bar button:active {
        opacity: 0.55;
      }

      .bar button span {
        font-size: 0.75rem;
        line-height: 1.2;
        font-weight: 600;
      }

      .rate {
        display: flex;
        align-items: center;
        gap: 0.125rem;
        height: 1.375rem;
        font-size: 1rem;
        font-variant-numeric: tabular-nums;
      }

      .rate .icon {
        width: 1rem;
        height: 1rem;
      }

      .where p {
        min-width: 0;
        display: flex;
        flex-direction: column;
        padding: 0 1rem 0 0.375rem;
        line-height: 1.2;
        white-space: nowrap;
      }

      .where p b {
        overflow: hidden;
        text-overflow: ellipsis;
        font: 700 1.25rem / 1.15 var(--font-title);
      }

      .where small {
        font-size: 0.75rem;
        font-weight: 600;
        color: var(--ink-2);
      }

      .score {
        gap: var(--s4);
        padding: 0 1.125rem;
        font-variant-numeric: tabular-nums;
      }

      .score p {
        display: flex;
        align-items: center;
        gap: 0.3125rem;
        white-space: nowrap;
      }

      .score b {
        font-size: 1.375rem;
      }

      .time b {
        min-width: 3.8em;
        text-align: right;
      }

      :host(:lang(en)) .time b {
        min-width: 3.1em;
      }

      .score small {
        font-size: var(--t-sm);
        font-weight: 600;
        color: var(--ink-2);
      }

      .score .icon {
        transition: color 420ms var(--ease);
      }

      .time .icon,
      .feathers.all .icon {
        color: var(--star);
        stroke: color-mix(in srgb, var(--star) 60%, #6b3b00);
      }

      .time.late .icon {
        color: var(--star-off);
        stroke: none;
      }

      .away {
        z-index: 2;
        position: absolute;
        inset: 0;
      }

      .menu {
        z-index: 3;
        position: absolute;
        top: var(--hud-clearance);
        max-height: calc(100% - var(--hud-clearance) - var(--safe-b) - 6rem);
        overflow-y: auto;
        scrollbar-width: thin;
        right: calc(var(--s3) + var(--safe-r));
        display: grid;
        min-width: min(14.5rem, 100% - var(--safe-l) - var(--safe-r) - 2 * var(--s3));
        max-width: calc(100% - var(--safe-l) - var(--safe-r) - 2 * var(--s3));
        padding: var(--s2);
        border-radius: 1.75rem;
        transform-origin: calc(100% - 2rem) -1.5rem;
        --glass: 1;
        opacity: calc(var(--ui) * var(--glass));
        transition:
          transform 460ms var(--glide),
          --glass 340ms var(--glide);
      }

      .menu[inert] {
        --glass: 0;
        transform: scale(0.55);
      }

      .menu button {
        display: flex;
        align-items: center;
        gap: var(--s3);
        min-height: 3rem;
        padding: 0 var(--s3);
        border-radius: 1.25rem;
        font-size: var(--t-md);
        font-weight: 600;
        text-align: left;
      }

      .menu button:disabled {
        opacity: 0.45;
      }

      @media (hover: hover) {
        .menu button:hover:enabled,
        .bar button:hover {
          background: var(--fill);
        }
      }

      .dock {
        --accent: var(--hot);
        position: absolute;
        left: calc((100% + var(--safe-l) - var(--safe-r)) / 2);
        bottom: calc(var(--edge) + var(--safe-b));
        display: grid;
        grid-template-columns: repeat(var(--n), minmax(9.5rem, 1fr));
        padding: 0.3125rem;
        border-radius: var(--r-pill);
        transform: translateX(-50%);
        transition: --accent 420ms var(--ease);
      }

      .dock.is-cold {
        --accent: var(--cold);
      }

      .thumb {
        position: absolute;
        inset: 0.3125rem;
        width: calc((100% - 0.625rem) / var(--n));
        border-radius: var(--r-pill);
        transform: translateX(calc(var(--at) * 100%));
        transition: transform 560ms var(--glide);
      }

      .dock button {
        position: relative;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 0.4375rem;
        min-height: 3.375rem;
        font-size: 1.1875rem;
        font-weight: 700;
        transition: color 420ms var(--ease);
      }

      .dock button[aria-checked='true'] {
        color: #fff;
      }

      .dock b {
        min-width: 1.625rem;
        padding: 0 0.375rem;
        border-radius: var(--r-pill);
        background: #fff;
        color: #0d2033;
        font-size: 1.0625rem;
        line-height: 1.5;
        text-align: center;
        font-variant-numeric: tabular-nums;
      }

      .dock .empty b {
        opacity: 0.7;
      }

      @media (max-height: 460px) {
        .bar button {
          min-width: 3rem;
        }

        .bar {
          border-radius: 1.5rem;
        }

        .bar button span {
          font-size: 0.6875rem;
        }

        .menu {
          grid-template-columns: repeat(2, minmax(0, 1fr));
          width: min(28rem, 100% - 2 * var(--s3) - var(--safe-l) - var(--safe-r));
          column-gap: var(--s2);
        }

        .menu button {
          font-size: var(--t-sm);
          gap: var(--s2);
        }
      }

      @media (max-height: 460px) {
        .score,
        .dock {
          opacity: var(--glass);
          transition:
            --glass 200ms var(--ease),
            --accent 420ms var(--ease);
        }
        :host([menu]) :is(.dock, .score) {
          --glass: 0;
          pointer-events: none;
        }
        .menu {
          top: calc(var(--safe-t) + 2 * var(--s3) + var(--hud-height));
          max-height: calc(100% - var(--safe-t) - var(--safe-b) - var(--hud-height) - 3 * var(--s3));
        }
      }

      @media (max-width: 360px) {
        .bar button {
          min-width: var(--tap);
        }
        .where p {
          padding-right: var(--s2);
        }

        .score {
          gap: var(--s2);
          padding-inline: var(--s3);
        }
        .where p b {
          font-size: var(--t-md);
        }
      }
      :host([stack]) header {
        grid-template-columns: minmax(0, 1fr) auto;
      }
      :host([stack]) .score {
        order: 1;
        grid-column: 1 / -1;
        justify-self: center;
        min-height: 2.75rem;
      }
      @media (max-width: 700px) {
        header {
          grid-template-columns: minmax(0, 1fr) auto;
        }

        .score {
          order: 1;
          grid-column: 1 / -1;
          justify-self: center;
          min-height: 2.75rem;
        }

        .menu {
          transform-origin: calc(100% - 2rem) -4.5rem;
        }
      }
    `,
  ]
}

declare global {
  interface HTMLElementTagNameMap {
    'sf-hud': SfHud
  }
}
