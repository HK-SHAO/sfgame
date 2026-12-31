import { t } from './messages.ts'
import { LitElement, css, html, nothing } from 'lit'
import { customElement, property, query, queryAll } from 'lit/decorators.js'
import { Glide, splinePath } from '../core/motion.ts'
import { CHAPTERS, levelNo, type Chapter } from '../game/levels.ts'
import { countStars } from '../game/stars.ts'
import { progress } from '../game/progress.ts'
import type { LevelDef } from '../game/types.ts'
import { iconLock, iconPlane } from './icons.ts'
import { base } from './shared-styles.ts'
import { starRow, starStyles } from './stars.ts'

const WAVES = [
  [0.85, 0.35, 0.7, 0.2, 0.45],
  [0.4, 0.85, 0.3, 0.6, 0.1],
  [0.15, 0.55, 0.9, 0.4, 0.2],
  [0.9, 0.55, 0.15, 0.5, 0.05],
  [0.3, 0.8, 0.25, 0.75, 0.3],
  [0.6, 0.1, 0.5, 0.9, 0.35],
]
const XS = [50, 150, 250, 350, 450]

@customElement('sf-level-route')
export class SfLevelRoute extends LitElement {
  @property({ attribute: false }) chapter: Chapter = CHAPTERS[0]
  @property({ attribute: false }) next: LevelDef | undefined
  @property({ attribute: false }) isOpen: (id: string) => boolean = () => true
  @query('svg.route') private svg!: SVGSVGElement
  @queryAll('.stop') private stops!: NodeListOf<HTMLElement>
  private ys = WAVES[0].map((y) => new Glide(y))
  private raf = 0
  private last = 0

  override disconnectedCallback() {
    cancelAnimationFrame(this.raf)
    this.raf = 0
    super.disconnectedCallback()
  }

  protected override updated() {
    if (!this.raf) {
      this.last = performance.now()
      this.tick(this.last)
    }
  }

  private tick = (now: number) => {
    const dt = Math.min(0.05, (now - this.last) / 1000)
    this.last = now
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    const target = WAVES[Math.max(0, CHAPTERS.indexOf(this.chapter)) % WAVES.length]
    this.ys.forEach((g, i) => (still ? g.jump(target[i]) : g.step(target[i], dt, 13 - i)))
    const d = splinePath(
      XS,
      this.ys.map((g) => g.value * 100),
    )
    this.svg.querySelectorAll('path').forEach((p) => p.setAttribute('d', d))
    this.stops.forEach((el, i) => el.style.setProperty('--y', String(this.ys[i].value)))
    this.raf = this.ys.every((g, i) => g.settled(target[i])) ? 0 : requestAnimationFrame(this.tick)
  }

  private pick(l: LevelDef, open: boolean) {
    this.dispatchEvent(new CustomEvent<LevelDef>(open ? 'pick' : 'locked', { detail: l }))
  }

  protected override render() {
    const { levels } = this.chapter
    const at = levels.findIndex((l) => !progress.completed(l.id))
    const flown = at < 0 ? levels.length - 1 : at
    return html`
      <svg class="route" viewBox="0 0 500 100" preserveAspectRatio="none" aria-hidden="true">
        <path class="ahead" vector-effect="non-scaling-stroke" />
        <path
          class="flown"
          vector-effect="non-scaling-stroke"
          style=${`clip-path: inset(-20% ${(4 - flown) * 20 + 10}% -20% 0)`}
        />
      </svg>
      ${levels.map((l) => {
        const open = this.isOpen(l.id)
        const done = progress.completed(l.id)
        const no = levelNo(l.id)
        const stars = progress.best(l.id)?.stars ?? 0
        const here = l === this.next
        return html`
          <button
            class="stop ${done ? 'done' : ''} ${open ? '' : 'locked'} ${here ? 'here' : ''}"
            aria-label=${t.stop(no, l.name, open ? countStars(stars) : null)}
            @click=${() => this.pick(l, open)}
          >
            <span class="plane">${iconPlane}</span>
            <span class="dot">${open ? no : iconLock}</span>
            <b>${l.name}</b>
            ${open ? starRow(stars) : nothing}
          </button>
        `
      })}
    `
  }

  static styles = [
    base,
    starStyles,
    css`
      :host {
        --amp: 2.25rem;
        --dot: 3.5rem;
        position: relative;
        display: grid;
        grid-template-columns: repeat(5, minmax(0, 1fr));
        padding-bottom: calc(var(--amp) + var(--s1));
      }

      .route {
        position: absolute;
        left: 0;
        top: calc(var(--dot) / 2);
        width: 100%;
        height: var(--amp);
        overflow: visible;
        fill: none;
        stroke-linecap: round;
      }

      .ahead {
        stroke: color-mix(in srgb, var(--ink) 45%, transparent);
        stroke-width: 0.25rem;
        stroke-dasharray: 0.0625rem 0.625rem;
      }

      .flown {
        stroke: var(--accent-text);
        stroke-width: 0.25rem;
        transition: clip-path 700ms var(--glide);
      }

      .stop {
        --y: 0.5;
        position: relative;
        display: grid;
        justify-items: center;
        align-content: start;
        gap: 0.1875rem;
        border-radius: var(--r-md);
        transform: translateY(calc(var(--y) * var(--amp)));
        min-width: 0;
      }

      .stop:focus-visible {
        outline: none;
      }

      .stop:focus-visible .dot {
        outline: 0.1875rem solid var(--cold-bright);
        outline-offset: var(--s1);
      }

      .dot {
        display: grid;
        place-content: center;
        width: var(--dot);
        height: var(--dot);
        border-radius: 50%;
        border: 0.1875rem solid var(--accent);
        background: var(--paper);
        color: var(--accent-text);
        font-size: 1.5rem;
        font-weight: 700;
        font-variant-numeric: tabular-nums;
        transition:
          transform 320ms var(--glide),
          background-color 320ms var(--glide),
          color 320ms var(--glide),
          border-color 320ms var(--glide);
      }

      .done .dot,
      .here .dot {
        background: var(--accent);
        color: #fff;
      }

      .locked .dot {
        border-color: transparent;
        background: color-mix(in srgb, var(--paper) 92%, var(--ink));
        color: var(--ink-2);
      }

      .stop:active .dot {
        transform: scale(0.93);
      }

      .here .dot {
        box-shadow: 0 0 0 0.3125rem color-mix(in srgb, var(--accent) 35%, transparent);
      }

      b {
        margin-top: 0.375rem;
        font: 700 1.25rem / 1.25 var(--font-title);
        white-space: nowrap;
        max-width: 100%;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      :host(:lang(en)) b {
        font-size: clamp(var(--t-xs), 2.6vw, var(--t-md));
      }

      .locked b {
        color: var(--ink-2);
      }

      .plane {
        position: absolute;
        top: -1.125rem;
        left: calc(50% + 0.75rem);
        z-index: 1;
        color: var(--ink);
        opacity: 0;
        transform: translate(-1.5rem, 1rem) scale(0.4);
        transition:
          opacity 420ms var(--glide),
          transform 620ms var(--glide);
      }

      .plane .icon {
        width: 1.75rem;
        height: 1.75rem;
      }

      .here .plane {
        opacity: 1;
        transform: none;
      }

      @media (hover: hover) {
        .stop:hover .dot {
          transform: scale(1.06);
        }
      }

      @media (max-width: 720px), (max-height: 460px) {
        :host {
          --amp: 1.5rem;
          --dot: 3.125rem;
        }

        b {
          font-size: 1.125rem;
        }

        .plane {
          left: calc(50% + var(--s2));
        }

        .plane .icon {
          width: 1.5rem;
          height: 1.5rem;
        }
      }

      @media (max-width: 620px) {
        :host(:lang(en)) b {
          font-size: var(--t-sm);
        }
      }

      @media (max-width: 360px), (max-height: 460px) and (max-width: 540px) {
        :host(:lang(en)) b {
          font-size: var(--t-xs);
        }

        .plane {
          left: calc(50% + var(--s1));
        }
      }
    `,
  ]
}

declare global {
  interface HTMLElementTagNameMap {
    'sf-level-route': SfLevelRoute
  }
}
