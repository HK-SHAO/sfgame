import { LitElement, css, html, nothing } from 'lit'
import { customElement, property, query, state } from 'lit/decorators.js'
import { fb } from '../core/feedback.ts'
import { CHAPTERS, LEVEL_ERRORS, LEVELS, isUnlocked, levelNo, type Chapter } from '../game/levels.ts'
import { countStars } from '../game/stars.ts'
import { progress } from '../game/progress.ts'
import { isToyHost } from '../toy/sdk.ts'
import { commitUnlock, unlocks } from '../toy/unlock.ts'
import { pushUnlocks } from '../toy/sync.ts'
import type { LevelDef } from '../game/types.ts'
import { base } from './shared-styles.ts'
import { iconGear, iconInfo, iconPencil, iconPlane, iconPlay, iconStar, iconTrophy, themeIcons } from './icons.ts'
import { glass } from './glass.ts'
import { logo } from './logo.ts'
import { PROMO_VIDEO_URL, onPromoClick } from './promo.ts'
import './engage-sheet.ts'
import './level-route.ts'

const SWIPE_PX = 48
const HOLD_MS = 600

@customElement('sf-title-screen')
export class SfTitleScreen extends LitElement {
  @property({ type: Boolean }) dev = false
  @property({ attribute: false }) chapter: Chapter = CHAPTERS[0]
  @state() private engageLevel: LevelDef | null = null
  @query('.deck') private deck!: HTMLElement
  private offProgress: (() => void) | null = null
  private ro = new ResizeObserver(() => this.emit('inset', this.clientHeight - this.deck.offsetTop))
  private swipeX: number | null = null
  private holdTimer = 0

  private emit<T>(type: string, detail?: T) {
    this.dispatchEvent(new CustomEvent(type, { detail }))
  }

  override connectedCallback() {
    super.connectedCallback()
    this.offProgress = progress.subscribe(() => this.requestUpdate())
    window.addEventListener('keydown', this.onKey)
  }

  override disconnectedCallback() {
    this.offProgress?.()
    this.ro.disconnect()
    clearTimeout(this.holdTimer)
    window.removeEventListener('keydown', this.onKey)
    super.disconnectedCallback()
  }

  protected override firstUpdated() {
    this.ro.observe(this.deck)
    this.ro.observe(this)
  }

  private isOpen = (id: string) => this.dev || unlocks.has(id) || isUnlocked(id, (k) => progress.completed(k))

  private get nextUp(): LevelDef | undefined {
    const todo = (l: LevelDef) => !progress.completed(l.id) && this.isOpen(l.id)
    return this.chapter.levels.find(todo) ?? LEVELS.find(todo)
  }

  private turn(dir: number) {
    const c = CHAPTERS[CHAPTERS.indexOf(this.chapter) + dir]
    if (c) this.emit('chapter', c)
  }

  private onKey = (e: KeyboardEvent) => {
    if (this.engageLevel || e.ctrlKey || e.metaKey || e.altKey) return
    if (e.key === 'ArrowLeft') this.turn(-1)
    else if (e.key === 'ArrowRight') this.turn(1)
  }

  private onSwipeStart = (e: PointerEvent) => {
    this.swipeX = e.clientX
  }

  private onSwipeEnd = (e: PointerEvent) => {
    if (this.swipeX === null) return
    const dx = e.clientX - this.swipeX
    this.swipeX = null
    if (Math.abs(dx) < SWIPE_PX) return
    this.deck.addEventListener('click', (c) => c.stopPropagation(), { capture: true, once: true })
    setTimeout(() => this.deck.dispatchEvent(new Event('click')))
    this.turn(dx > 0 ? -1 : 1)
  }

  private onAboutDown = () => {
    this.holdTimer = window.setTimeout(() => {
      this.holdTimer = 0
      this.emit('dev-page')
    }, HOLD_MS)
  }

  private onAboutRelease = () => clearTimeout(this.holdTimer)

  private onUnlock = (e: CustomEvent<{ id: string; points: number }>) => {
    const { id, points } = e.detail
    if (!commitUnlock(id, points)) return
    fb.uiEnter()
    pushUnlocks()
    this.engageLevel = null
  }

  protected override render() {
    const stars = LEVELS.reduce((n, l) => n + countStars(progress.best(l.id)?.stars ?? 0), 0)
    const next = this.nextUp
    return html`
      <main>
        <header>
          <h1>${logo}<span>用温度创造风</span></h1>
          ${this.renderLinks(stars)}
        </header>
        <section
          ${glass('panel')}
          class="deck"
          @pointerdown=${this.onSwipeStart}
          @pointerup=${this.onSwipeEnd}
          @pointercancel=${() => (this.swipeX = null)}
        >
          ${this.renderChapters()}
          <div class="lead">
            <div class="where">
              <h2 class="title-font">${next?.name ?? this.chapter.name}</h2>
              <p>${next ? `第 ${levelNo(next.id)} 关 · ${next.tagline}` : this.chapter.motto}</p>
            </div>
            ${
              next
                ? html`<button ${glass('accent')} class="cta" @click=${() => this.emit('start', next.id)}>
                    ${iconPlane}${stars === 0 ? '开始玩' : '继续玩'}
                  </button>`
                : nothing
            }
          </div>
          <sf-level-route
            .chapter=${this.chapter}
            .next=${next}
            .isOpen=${this.isOpen}
            @pick=${(e: CustomEvent<LevelDef>) => this.emit('start', e.detail.id)}
            @locked=${(e: CustomEvent<LevelDef>) => (this.engageLevel = e.detail)}
          ></sf-level-route>
        </section>
        ${
          LEVEL_ERRORS.length > 0
            ? html`<div class="errors" role="alert">
                <b>关卡加载失败 ${LEVEL_ERRORS.length} 个</b>
                ${LEVEL_ERRORS.map((m) => html`<p>${m}</p>`)}
              </div>`
            : nothing
        }
      </main>
      ${
        this.engageLevel
          ? html`<sf-engage-sheet
              .levelId=${this.engageLevel.id}
              .levelName=${this.engageLevel.name}
              .prior=${LEVELS[levelNo(this.engageLevel.id) - 2]}
              .next=${next}
              @play=${(e: CustomEvent<string>) => this.emit('start', e.detail)}
              .usedPoints=${unlocks.size}
              @close=${() => (this.engageLevel = null)}
              @unlock=${this.onUnlock}
            ></sf-engage-sheet>`
          : nothing
      }
    `
  }

  private renderChapters() {
    const active = CHAPTERS.indexOf(this.chapter)
    return html`
      <nav class="chapters" aria-label="篇章" style=${`--at: ${active}; --n: ${CHAPTERS.length}`}>
        <i ${glass('thumb')} class="thumb"></i>
        ${CHAPTERS.map((c, i) => {
          const done = c.levels.filter((l) => progress.completed(l.id)).length
          return html`
            <button
              aria-pressed=${i === active}
              aria-label="${c.name}，已通关 ${done} / ${c.levels.length}"
              @click=${() => i !== active && this.emit('chapter', c)}
            >
              ${themeIcons[c.theme]}<span>${c.name}</span>${done > 0 ? html`<small>${done}/${c.levels.length}</small>` : nothing}
            </button>
          `
        })}
      </nav>
    `
  }

  private renderLinks(stars: number) {
    return html`
      <nav ${glass('float')} class="links" aria-label="更多">
        <span class="total" aria-label="已得 ${stars} 颗星，共 ${LEVELS.length * 3} 颗">
          ${iconStar}<b>${stars}</b>/${LEVELS.length * 3}
        </span>
        <a href=${PROMO_VIDEO_URL} target="_blank" rel="noopener" @click=${onPromoClick}
          >${iconPlay}<span>视频</span></a
        >
        ${
          isToyHost()
            ? html`<button @click=${() => this.emit('rank')}>${iconTrophy}<span>排行</span></button>`
            : html`<button @click=${() => this.emit('create')}>${iconPencil}<span>创作</span></button>`
        }
        ${
          this.dev
            ? html`<button @click=${() => this.emit('dev-page')}>${iconGear}<span>开发</span></button>`
            : html`<button
                @pointerdown=${this.onAboutDown}
                @pointerup=${this.onAboutRelease}
                @pointercancel=${this.onAboutRelease}
                @pointerleave=${this.onAboutRelease}
                @contextmenu=${(e: Event) => e.preventDefault()}
                @click=${() => this.emit('about')}
              >
                ${iconInfo}<span>关于</span>
              </button>`
        }
      </nav>
    `
  }

  static styles = [
    base,
    css`
      :host {
        display: block;
        pointer-events: none;
      }

      main {
        opacity: var(--ui);
        height: 100%;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        gap: var(--s3);
        padding: calc(var(--s4) + var(--safe-t)) calc(var(--s4) + var(--safe-r)) calc(var(--s4) + var(--safe-b))
          calc(var(--s4) + var(--safe-l));
      }

      main > header,
      .deck,
      .errors {
        pointer-events: auto;
      }

      main > header {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: var(--s4);
      }

      h1 {
        display: grid;
        justify-items: center;
      }

      .logo {
        display: block;
        height: 7.5rem;
        fill: #fff;
      }

      .logo .rim {
        stroke: #0d2033;
        fill: #0d2033;
        stroke-width: 9;
        stroke-linejoin: round;
      }

      .logo .face .fire {
        fill: var(--hot-bright);
      }

      h1 span {
        padding: 0.1875rem 0.875rem;
        border-radius: var(--r-pill);
        background: #0d2033;
        color: #fff;
        font-size: var(--t-sm);
        font-weight: 600;
        letter-spacing: 0.1em;
      }

      .links {
        display: flex;
        padding: 0 var(--s2);
        border-radius: var(--r-pill);
      }

      .links > * {
        display: flex;
        align-items: center;
        gap: 0.375rem;
        min-height: 3.25rem;
        padding: 0 0.875rem;
        border-radius: var(--r-pill);
        color: var(--ink);
        font-size: var(--t-md);
        font-weight: 600;
        text-decoration: none;
        white-space: nowrap;
        transition: opacity 260ms var(--ease);
      }

      .links > :is(a, button):active {
        opacity: 0.6;
      }

      .links .icon {
        width: 1.25rem;
        height: 1.25rem;
      }

      .total {
        font-variant-numeric: tabular-nums;
      }

      .total .icon {
        color: var(--star);
      }

      .total b {
        font-size: var(--t-md);
        margin-right: -0.25rem;
      }

      .deck {
        width: min(64rem, 100%);
        margin: 0 auto;
        display: grid;
        grid-template-columns: 17rem 1fr;
        column-gap: var(--s5);
        padding: var(--s3) var(--s3) 0;
        border-radius: 2.125rem;
        touch-action: pan-y;
      }

      .chapters {
        grid-column: 1 / -1;
        position: relative;
        display: grid;
        grid-template-columns: repeat(var(--n), 1fr);
        padding: 0.25rem;
        border-radius: 1.3125rem;
        box-shadow: inset 0 0 0 1px var(--line);
      }

      .thumb {
        position: absolute;
        inset: 0.25rem;
        width: calc((100% - 0.5rem) / var(--n));
        border-radius: 1.0625rem;
        transform: translateX(calc(var(--at) * 100%));
        transition: transform 620ms var(--glide);
      }

      .chapters button {
        position: relative;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 0.375rem;
        min-height: 2.875rem;
        border-radius: 1.0625rem;
        color: var(--ink);
        font-size: var(--t-md);
        font-weight: 600;
        transition: color 420ms var(--ease);
      }

      .chapters button[aria-pressed='true'] {
        color: #fff;
      }

      .chapters small {
        font-size: var(--t-xs);
        font-weight: 500;
        font-variant-numeric: tabular-nums;
      }

      .lead {
        display: grid;
        align-content: center;
        gap: var(--s4);
        padding: var(--s4) 0 var(--s5) var(--s3);
      }

      .where h2 {
        font-size: 2.5rem;
        line-height: 1.15;
      }

      .where p {
        color: var(--ink-2);
        font-size: var(--t-md);
      }

      .cta {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: var(--s3);
        min-height: 4rem;
        padding: 0 1.5rem;
        border-radius: var(--r-pill);
        color: #fff;
        font-size: 1.5rem;
        font-weight: 700;
      }

      .cta .icon {
        width: 1.875rem;
        height: 1.875rem;
      }

      sf-level-route {
        align-self: center;
        padding-top: var(--s5);
      }

      .errors {
        position: absolute;
        inset: 30% 10% auto;
        max-height: 40%;
        overflow: auto;
        padding: var(--s4);
        background: #fff;
        color: #0d2033;
        border: 0.125rem solid var(--hot);
        border-radius: var(--r-md);
        font-size: var(--t-sm);
        user-select: text;
      }

      @media (max-height: 460px) {
        main {
          padding-block: calc(var(--s2) + var(--safe-t)) calc(var(--s2) + var(--safe-b));
        }

        .logo {
          height: 4.75rem;
        }

        h1 span,
        .where p {
          display: none;
        }

        .deck {
          grid-template-columns: 13rem 1fr;
        }

        .chapters button {
          min-height: 2.5rem;
        }

        .lead {
          gap: var(--s2);
          padding: var(--s2) 0 var(--s3) var(--s2);
        }

        .where h2 {
          font-size: 1.75rem;
        }

        .cta {
          min-height: 3.25rem;
        }

        sf-level-route {
          padding-top: var(--s4);
        }
      }

      @media (max-width: 760px) and (orientation: portrait) {
        main > header {
          flex-direction: column-reverse;
          align-items: center;
          gap: var(--s4);
        }

        .links {
          padding: 0 var(--s1);
        }

        .links > * {
          padding: 0 0.6875rem;
        }

        .deck {
          grid-template-columns: 1fr;
          row-gap: var(--s4);
          padding: var(--s3);
        }

        .chapters button {
          flex-direction: column;
          gap: 0.125rem;
          min-height: 3.875rem;
          padding: 0.375rem 0;
          font-size: var(--t-sm);
        }

        .chapters small {
          display: none;
        }

        .lead {
          display: contents;
        }

        .where {
          display: flex;
          align-items: baseline;
          gap: var(--s3);
          padding-left: var(--s2);
        }

        .where h2 {
          font-size: 1.875rem;
        }

        sf-level-route {
          order: 1;
          padding-top: var(--s3);
        }

        .cta {
          order: 2;
        }
      }
    `,
  ]
}

declare global {
  interface HTMLElementTagNameMap {
    'sf-title-screen': SfTitleScreen
  }
}
