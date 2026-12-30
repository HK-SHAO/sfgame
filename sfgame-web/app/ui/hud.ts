import { LitElement, css, html, nothing } from 'lit'
import { customElement, property, query, state } from 'lit/decorators.js'
import type { HudState, LevelDef } from '../game/types.ts'
import type { SourceKind } from '../sim/types.ts'
import { fb } from '../core/feedback.ts'
import { levelNo } from '../game/levels.ts'
import { base } from './shared-styles.ts'
import { glass } from './glass.ts'
import {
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
  { kind: 'hot', name: '热源', icon: iconFlame },
  { kind: 'cold', name: '冷源', icon: iconSnow },
] as const

const count = (n: number) => (n === Infinity ? '∞' : String(n))

@customElement('sf-hud')
export class SfHud extends LitElement {
  @property({ attribute: false }) hud!: HudState
  @property({ attribute: false }) level!: LevelDef
  @property({ attribute: false }) kind: SourceKind = 'hot'
  @property({ type: Number }) time = 0
  @property({ type: Boolean }) muted = false
  @property({ type: Number }) rate = 1
  @state() private menu = false
  @state() private help = false
  @query('.dock') private dock?: HTMLElement

  private send(type: string) {
    this.menu = false
    this.dispatchEvent(new Event(type))
  }

  private pick(kind: SourceKind) {
    if (kind === this.kind) return
    fb.uiClick()
    this.dispatchEvent(new CustomEvent<SourceKind>('kind', { detail: kind }))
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
          <button @click=${() => this.send('back')}>${iconHome}<span>主页</span></button>
          <p>${no > 0 ? html`<small>第 ${no} 关</small>` : nothing}<b>${level.name}</b></p>
        </div>
        ${this.renderScore()}
        <div ${glass('float')} class="bar tools">
          <button @click=${() => this.send('speed')} aria-label="速度 ${this.rate} 倍">
            <b class="rate">${iconFast}${this.rate}×</b><span>速度</span>
          </button>
          <button class="pause" @click=${() => this.send('pause')} aria-pressed=${hud.paused}>
            ${hud.paused ? iconPlay : iconPause}<span>${hud.paused ? '继续' : '暂停'}</span>
          </button>
          <button @click=${() => this.send('restart')} aria-label="重新飞">${iconReset}<span>重飞</span></button>
          <button @click=${this.toggleMenu} aria-expanded=${this.menu} aria-haspopup="menu" aria-label="更多">
            ${iconMore}<span>更多</span>
          </button>
        </div>
      </header>
      ${this.renderMenu()} ${this.renderDock()}
      ${
        this.help
          ? html`<sf-help-sheet .cold=${level.budget.cold > 0} @close=${() => (this.help = false)}></sf-help-sheet>`
          : nothing
      }
    `
  }

  private renderScore() {
    const { par, feathers } = this.level
    const late = par !== undefined && this.time > par
    const all = this.hud.feathers >= feathers.length
    return html`
      <div ${glass('float')} class="bar score">
        <p class="time ${late ? 'late' : ''}" title="总用时 = 飞行时间 + 罚时">
          ${iconStar}<b>${this.time.toFixed(1)}</b>${par ? html`<small>/ ${par} 秒</small>` : html`<small>秒</small>`}
        </p>
        ${
          feathers.length > 0
            ? html`<p class="feathers ${all ? 'all' : ''}" aria-label="光羽 ${this.hud.feathers} / ${feathers.length}">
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
        <button role="menuitem" @click=${this.openHelp}>${iconHelp}怎么玩</button>
        <button role="menuitem" @click=${() => this.dispatchEvent(new Event('sound'))}>
          ${this.muted ? iconSoundOff : iconSoundOn}声音：${this.muted ? '关' : '开'}
        </button>
        <button role="menuitem" @click=${() => this.send('share')}>${iconShare}分享我的摆法</button>
        <button role="menuitem" @click=${() => this.send('fullreset')} ?disabled=${this.hud.sources === 0}>
          ${iconTrash}清空热源冷源
        </button>
      </div>
    `
  }

  private renderDock() {
    const { budget } = this.level
    const kinds = KINDS.filter((k) => budget[k.kind] > 0)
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
        aria-label="选择要放的东西"
        style=${`--at: ${at}; --n: ${kinds.length}`}
      >
        <i ${glass('thumb')} class="thumb"></i>
        ${kinds.map(
          (k, i) => html`
            <button
              class="${k.kind} ${left[k.kind] === 0 ? 'empty' : ''}"
              role="radio"
              aria-checked=${i === at}
              aria-label="${k.name}，还剩 ${count(left[k.kind])} 个"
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
        gap: var(--s2);
        padding: calc(var(--s3) + var(--safe-t)) calc(var(--s3) + var(--safe-r)) 0 calc(var(--s3) + var(--safe-l));
      }

      .bar {
        display: flex;
        align-items: center;
        min-height: 3.5rem;
        padding: 0 var(--s1);
        border-radius: 1.75rem;
      }

      .where {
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
        min-height: 3.5rem;
        border-radius: 1.5rem;
        transition: opacity 260ms var(--ease);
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
        display: flex;
        flex-direction: column;
        padding: 0 1rem 0 0.375rem;
        line-height: 1.2;
        white-space: nowrap;
      }

      .where p b {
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
        min-width: 2.75rem;
        text-align: right;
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
        position: absolute;
        inset: 0;
      }

      .menu {
        position: absolute;
        top: calc(4.75rem + var(--safe-t));
        right: calc(var(--s3) + var(--safe-r));
        display: grid;
        min-width: 13.5rem;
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
        left: 50%;
        bottom: calc(var(--s4) + var(--safe-b));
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
          min-height: 3rem;
        }

        .bar {
          min-height: 3rem;
          border-radius: 1.5rem;
        }

        .bar button span {
          display: none;
        }

        .menu {
          top: calc(4.25rem + var(--safe-t));
        }
      }

      @media (max-width: 620px) {
        header {
          grid-template-columns: auto 1fr;
        }

        .score {
          order: 1;
          grid-column: 1 / -1;
          justify-self: center;
          min-height: 2.75rem;
        }

        .menu {
          top: calc(8.25rem + var(--safe-t));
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
