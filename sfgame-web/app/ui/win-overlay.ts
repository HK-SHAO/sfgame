import { t } from './messages.ts'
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
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.counted = 1
      return
    }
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
      { bit: STAR.clear, label: t.arrive },
      { bit: STAR.pace, label: par ? t.within(formatTime(par)) : t.noLimit },
      {
        bit: STAR.feathers,
        label: feathers.length ? `${t.feathers} ${this.hud.feathers}/${feathers.length}` : t.noFeathers,
      },
    ]
    return html`
      <section ${glass('panel')} role="dialog" aria-label=${t.won}>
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
        <div class="summary">
          <h2 class="title-font">${win.title}</h2>
          <p class="text">${win.text}</p>
          <p class="total">
            <b>${formatTime((time + extra) * this.counted)}</b>
            ${this.result.best ? html`<em>${t.record}</em>` : nothing}
          </p>
          <dl class="parts">
            <div>
              <dt>${t.flight}</dt>
              <dd>${formatTime(time)}</dd>
            </div>
            <div>
              <dt>${t.sources}</dt>
              <dd>+${formatTime(sources * SOURCE_PENALTY)}</dd>
            </div>
            ${
              ground >= 0.05
                ? html`<div>
                    <dt>${t.ground}</dt>
                    <dd>+${formatTime(ground)}</dd>
                  </div>`
                : nothing
            }
          </dl>
          ${this.bestTotal !== undefined && !this.result.best ? html`<p class="best">${t.best} ${formatTime(this.bestTotal)}</p>` : nothing}
        </div>
        <div class="actions">
          <button class="btn primary next" @click=${() => this.send(this.hasNext ? 'next' : 'replay')}>
            ${this.hasNext ? html`${t.next}${iconNext}` : html`${iconReset}${t.replay}`}
          </button>
          <div class="row">
            ${this.hasNext ? html`<button class="btn" @click=${() => this.send('replay')}>${iconReset}${t.replay}</button>` : nothing}
            <button class="btn" @click=${() => this.send('back')}>${iconHome}${t.home}</button>
            ${
              this.shareable
                ? html`<button class="btn" @click=${() => (this.shareOpen = true)}>${iconShare}${t.share}</button>`
                : nothing
            }
          </div>
        </div>
      </section>
      ${
        this.shareOpen
          ? html`<sf-share-sheet
              .query=${`lv=${this.level.id}`}
              tip=${t.challenge}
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
        padding: var(--frame);
      }

      section {
        width: min(27rem, 100%);
        max-height: 100%;
        margin: auto;
        overflow-y: auto;
        padding: var(--panel-pad);
        border-radius: var(--r-panel);
        overscroll-behavior: contain;
        scrollbar-width: thin;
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
        margin-bottom: var(--s4);
        column-gap: var(--s1);
      }

      li {
        display: grid;
        justify-items: center;
        align-content: start;
        gap: var(--s2);
        line-height: 1.35;
        text-wrap: balance;
        font-size: var(--t-sm);
        font-weight: 600;
        color: var(--ink-2);
      }

      li:nth-child(2) i {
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
        font-size: 2.25rem;
        overflow-wrap: anywhere;
        line-height: 1.25;
      }

      .text {
        width: fit-content;
        margin: var(--s1) auto 0;
        line-height: var(--leading);
        font-size: var(--t-md);
        color: var(--ink-2);
        text-wrap: pretty;
        text-align: left;
        overflow-wrap: anywhere;
      }

      .total {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: center;
        margin-top: var(--s4);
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
        display: flex;
        margin: var(--s3) 0 0;
        padding: var(--s3) 0;
        border-radius: var(--r-group);
        background: var(--fill);
        font-size: var(--t-sm);
        line-height: 1.4;
        color: var(--ink-2);
      }

      .parts div {
        flex: 1;
        min-width: 0;
      }

      .parts div + div {
        border-left: 1px solid var(--line);
      }

      dd {
        margin: var(--s1) 0 0;
        color: var(--ink);
        font-variant-numeric: tabular-nums;
        font-weight: 600;
        white-space: nowrap;
      }

      .best {
        margin-top: var(--s2);
        color: var(--ink-2);
        font-size: var(--t-sm);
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
        font-size: var(--t-sm);
      }

      @media (max-height: 500px) and (min-width: 460px) {
        section {
          width: min(44rem, 100%);
          display: grid;
          grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr);
          grid-template-rows: 1fr auto;
          column-gap: var(--s5);
        }

        .summary {
          grid-area: 1 / 1 / 3 / 2;
          align-self: center;
          text-align: left;
        }

        h2 {
          font-size: var(--t-xl);
        }

        .text {
          margin-inline: 0;
          font-size: var(--t-sm);
        }

        .total {
          margin-top: var(--s2);
          justify-content: start;
        }

        .total b {
          font-size: 2rem;
        }

        .parts {
          display: grid;
          margin-top: var(--s2);
          padding: var(--s2) var(--s3);
          gap: var(--s1);
          border-radius: var(--r-md);
        }

        .parts div {
          display: flex;
          justify-content: space-between;
        }

        .parts div + div {
          border: 0;
        }

        dd {
          margin: 0;
        }

        ul {
          grid-area: 1 / 2;
          align-self: center;
          margin: var(--s2) 0 var(--s4);
        }

        .actions {
          grid-area: 2 / 2;
        }

        .next {
          margin: 0 0 var(--s2);
          min-height: 3.25rem;
        }

        li .icon {
          width: 3rem;
          height: 3rem;
        }
      }

      @media (max-width: 360px), (max-height: 500px) and (max-width: 640px) {
        li {
          font-size: var(--t-xs);
        }

        .row .btn {
          flex-direction: column;
          border-radius: var(--r-md);
          padding: var(--s2) var(--s1);
          font-size: var(--t-xs);
          gap: var(--s1);
        }

        .row .icon {
          width: var(--t-lg);
          height: var(--t-lg);
        }
      }

      @media (orientation: portrait) {
        section {
          margin-bottom: 0;
        }
      }

      @media (min-width: 900px) and (min-height: 501px) {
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
