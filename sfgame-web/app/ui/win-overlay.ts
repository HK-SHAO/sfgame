import { LitElement, css, html, nothing } from 'lit'
import { customElement, property, state } from 'lit/decorators.js'
import type { HudState, LevelDef } from '../game/types.ts'
import { STAR } from '../game/stars.ts'
import { SOURCE_PENALTY, formatTime } from '../game/timer.ts'
import { fb } from '../core/feedback.ts'
import { ramp } from '../core/motion.ts'
import { base, buttons } from './shared-styles.ts'
import { glass } from './glass.ts'
import { iconHome, iconNext, iconReset, iconShare, iconStar } from './icons.ts'
import './share-sheet.ts'

export interface WinResult {
  best: boolean
  stars: number
  gained: number
}

const STAR_AT_MS = 480
const STAR_GAP_MS = 280

@customElement('sf-win-overlay')
export class SfWinOverlay extends LitElement {
  @property({ attribute: false }) level!: LevelDef
  @property({ attribute: false }) hud!: HudState
  @property({ attribute: false }) result: WinResult = { best: false, stars: 0, gained: 0 }
  @property({ attribute: false }) bestTotal: number | undefined = undefined
  @property({ type: Boolean }) hasNext = false
  @property({ type: Boolean }) shareable = false
  @state() private shareOpen = false
  @state() private counted = 0
  private timers: number[] = []
  private raf = 0

  private send(type: 'next' | 'replay' | 'back') {
    this.dispatchEvent(new CustomEvent(type))
  }

  protected override firstUpdated() {
    let nth = 0
    ;[STAR.clear, STAR.pace, STAR.feathers].forEach((bit, i) => {
      if (!(this.result.stars & bit)) return
      const n = nth++
      this.timers.push(window.setTimeout(() => fb.star(n), STAR_AT_MS + i * STAR_GAP_MS))
    })
    const t0 = performance.now()
    const tick = (now: number) => {
      this.counted = ramp(now - t0, 200, 1200)
      if (this.counted < 1) this.raf = requestAnimationFrame(tick)
    }
    this.raf = requestAnimationFrame(tick)
  }

  override disconnectedCallback() {
    this.timers.forEach(clearTimeout)
    cancelAnimationFrame(this.raf)
    super.disconnectedCallback()
  }

  protected override render() {
    const { time, extra, sources } = this.hud
    const { par, feathers, win } = this.level
    const ground = Math.max(0, extra - sources * SOURCE_PENALTY)
    const goals = [
      { bit: STAR.clear, label: '到达旗帜' },
      { bit: STAR.pace, label: par ? `${par} 秒内` : '不限时' },
      { bit: STAR.feathers, label: feathers.length ? `光羽 ${this.hud.feathers}/${feathers.length}` : '没有光羽' },
    ]
    return html`
      <section ${glass('panel')} role="dialog" aria-label="过关">
        <ul>
          ${goals.map(
            (g, i) =>
              html`<li
                class=${this.result.stars & g.bit ? 'on' : ''}
                style=${`--at: ${STAR_AT_MS + i * STAR_GAP_MS}ms`}
              >
                <i>${iconStar}${iconStar}</i><span>${g.label}</span>
              </li>`,
          )}
        </ul>
        <h2 class="title-font">${win.title}</h2>
        <p class="text">${win.text}</p>
        <p class="total">
          <b>${((time + extra) * this.counted).toFixed(1)}</b> 秒 ${this.result.best ? html`<em>新纪录</em>` : nothing}
        </p>
        <p class="parts">
          飞行 ${formatTime(time)} · 放源 +${sources * SOURCE_PENALTY}
          秒${ground >= 0.05 ? ` · 贴地 +${ground.toFixed(1)} 秒` : ''}
          ${this.bestTotal !== undefined && !this.result.best ? html` · 最好 ${formatTime(this.bestTotal)}` : nothing}
        </p>
        <button class="btn primary next" @click=${() => this.send(this.hasNext ? 'next' : 'replay')}>
          ${this.hasNext ? html`下一关${iconNext}` : html`${iconReset}再飞一次`}
        </button>
        <div class="row">
          ${this.hasNext ? html`<button class="btn" @click=${() => this.send('replay')}>${iconReset}再飞一次</button>` : nothing}
          <button class="btn" @click=${() => this.send('back')}>${iconHome}主页</button>
          ${
            this.shareable
              ? html`<button class="btn" @click=${() => (this.shareOpen = true)}>${iconShare}分享</button>`
              : nothing
          }
        </div>
      </section>
      ${
        this.shareOpen
          ? html`<sf-share-sheet
              .query=${`lv=${this.level.id}`}
              tip="把这一关发给朋友，看谁飞得更快。"
              @close=${() => (this.shareOpen = false)}
            ></sf-share-sheet>`
          : nothing
      }
    `
  }

  static styles = [
    base,
    buttons,
    css`
      :host {
        position: absolute;
        inset: 0;
        z-index: 5;
        display: flex;
        padding: calc(var(--s4) + var(--safe-t)) calc(var(--s4) + var(--safe-r)) calc(var(--s4) + var(--safe-b))
          calc(var(--s4) + var(--safe-l));
      }

      section {
        width: min(25rem, 100%);
        max-height: 100%;
        margin: auto;
        overflow-y: auto;
        padding: var(--s5);
        border-radius: 2.25rem;
        text-align: center;
        opacity: var(--ui);
        animation: open 760ms 120ms var(--glide) backwards;
      }

      @keyframes open {
        from {
          --glass: 0;
          opacity: 0;
          transform: translateY(2rem) scale(0.9);
        }
      }

      ul {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        margin-bottom: var(--s3);
      }

      li {
        display: grid;
        justify-items: center;
        gap: 0.375rem;
        font-size: var(--t-sm);
        font-weight: 600;
        color: var(--ink-2);
      }

      li:nth-child(2) {
        translate: 0 -0.5rem;
      }

      li i {
        position: relative;
        color: var(--star-off);
      }

      li .icon {
        width: 4rem;
        height: 4rem;
      }

      li .icon:last-child {
        position: absolute;
        inset: 0;
        color: var(--star);
        opacity: 0;
      }

      li.on .icon:last-child {
        animation: pop 720ms var(--at) both;
      }

      @keyframes pop {
        0% {
          opacity: 0;
          transform: scale(2) rotate(-40deg);
        }
        45% {
          opacity: 1;
          transform: scale(0.92) rotate(4deg);
        }
        70% {
          opacity: 1;
          transform: scale(1.05) rotate(-1deg);
        }
        100% {
          opacity: 1;
          transform: none;
        }
      }

      h2 {
        font-size: 2.375rem;
        line-height: 1.25;
      }

      .text {
        margin-top: var(--s1);
        line-height: 1.6;
        font-size: var(--t-md);
        color: var(--ink-2);
        text-wrap: balance;
      }

      .total {
        margin-top: var(--s3);
        font-weight: 600;
      }

      .total b {
        font-size: 2.5rem;
        line-height: 1.2;
        font-variant-numeric: tabular-nums;
      }

      .total em {
        margin-left: var(--s2);
        padding: 0.125rem 0.625rem;
        border-radius: var(--r-pill);
        background: var(--star);
        color: #3b2300;
        font-style: normal;
        font-size: var(--t-sm);
        font-weight: 700;
      }

      .parts {
        font-size: var(--t-sm);
        color: var(--ink-2);
      }

      .next {
        width: 100%;
        min-height: 3.75rem;
        margin: var(--s4) 0 var(--s2);
        font-size: 1.375rem;
      }

      .row {
        display: flex;
        gap: var(--s2);
      }

      .row .btn {
        flex: auto;
        padding: 0 var(--s2);
      }

      @media (max-height: 460px) {
        section {
          width: min(38rem, 100%);
          display: grid;
          grid-template-columns: 1fr 1fr;
          column-gap: var(--s5);
        }

        ul,
        .next,
        .row {
          grid-column: 2;
        }

        h2,
        .text,
        .total,
        .parts {
          grid-column: 1;
        }

        h2 {
          padding-top: var(--s4);
        }

        ul {
          grid-row: 1 / 4;
          align-self: center;
        }

        .next {
          grid-row: 4;
          margin: 0 0 var(--s2);
          min-height: 3rem;
        }

        .row {
          grid-row: 5;
        }

        li .icon {
          width: 3rem;
          height: 3rem;
        }
      }

      @media (orientation: portrait) {
        section {
          margin-bottom: 0;
        }
      }

      @media (min-width: 900px) and (min-height: 461px) {
        section {
          margin-right: 7%;
        }
      }
    `,
  ]
}

declare global {
  interface HTMLElementTagNameMap {
    'sf-win-overlay': SfWinOverlay
  }
}
