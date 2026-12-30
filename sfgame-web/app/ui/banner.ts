import { t } from './messages.ts'
import { LitElement, css, html, nothing, type PropertyValues } from 'lit'
import { customElement, property, state } from 'lit/decorators.js'
import type { LevelDef } from '../game/types.ts'
import { levelNo } from '../game/levels.ts'
import { base } from './shared-styles.ts'
import { glass } from './glass.ts'

const INTRO_MS = 2800
const SAY_MS = 2000
const SWAP_MS = 300

@customElement('sf-banner')
export class SfBanner extends LitElement {
  @property() hint = ''
  @state() private level: LevelDef | null = null
  @state() private note = ''
  @state() private text = ''
  @state() private on = false
  private swapTimer = 0
  private introTimer = 0
  private noteTimer = 0

  intro(level: LevelDef) {
    clearTimeout(this.introTimer)
    this.note = ''
    if (level.hint) {
      this.level = null
      return
    }
    this.level = level
    this.introTimer = window.setTimeout(() => (this.level = null), INTRO_MS)
  }

  say(text: string) {
    clearTimeout(this.noteTimer)
    this.note = text
    this.noteTimer = window.setTimeout(() => (this.note = ''), SAY_MS)
  }

  override disconnectedCallback() {
    clearTimeout(this.introTimer)
    clearTimeout(this.noteTimer)
    clearTimeout(this.swapTimer)
    super.disconnectedCallback()
  }

  protected override willUpdate(changed: PropertyValues) {
    if (!changed.has('hint') && !changed.has('note') && !changed.has('level')) return
    const line = this.note || (this.level ? '' : this.hint)
    clearTimeout(this.swapTimer)
    if (line === this.text) this.on = line !== ''
    else if (this.on) {
      this.on = false
      this.swapTimer = window.setTimeout(() => this.show(line), SWAP_MS)
    } else this.show(line)
  }

  private show(line: string) {
    if (!line) return
    this.text = line
    this.on = true
  }

  protected override render() {
    const no = this.level ? levelNo(this.level.id) : 0
    return html`
      ${
        this.level
          ? html`<div class="intro">
              ${no > 0 ? html`<span>${t.level(no)}</span>` : nothing}
              <h2 class="title-font">
                ${Array.from(this.level.name)
                  .slice(0, 64)
                  .map((c, i) => html`<i style=${`--i: ${Math.min(i, 12)}`}>${c}</i>`)}
              </h2>
              <p>${this.level.tagline}</p>
            </div>`
          : nothing
      }
      <div class="low" role="status"><p ${glass('float')} class=${this.on ? 'on' : ''}>${this.text}</p></div>
    `
  }

  static styles = [
    base,
    css`
      :host {
        position: absolute;
        inset: 0;
        z-index: 2;
        pointer-events: none;
        opacity: var(--ui);
      }

      .intro {
        position: absolute;
        filter: opacity(var(--banner, 1));
        transition: filter 280ms var(--ease);
        inset: max(22%, var(--hud-clearance)) var(--safe-r) auto var(--safe-l);
        text-align: center;
        color: #fff;
        text-shadow:
          0 0 0.25rem rgb(8 18 32 / 0.7),
          0 0.125rem 1.25rem rgb(8 18 32 / 0.75);
        animation: pass ${INTRO_MS}ms both;
      }

      .intro span {
        font-size: 1.125rem;
        font-weight: 700;
        letter-spacing: 0.2em;
      }

      h2 {
        display: flex;
        justify-content: center;
        gap: 0.12em;
        font-size: 5rem;
        flex-wrap: wrap;
        overflow: hidden;
        max-height: 2.4em;
        line-height: 1.2;
      }

      :host(:lang(en)) h2 {
        font-size: min(4rem, 12vw);
        gap: 0;
      }

      h2 i {
        font-style: normal;
        animation: lift 900ms calc(var(--i) * 90ms) var(--glide) both;
      }

      .intro p {
        padding-inline: var(--s4);
        overflow-wrap: anywhere;
        font-size: 1.375rem;
        font-weight: 600;
        animation: lift 900ms 240ms var(--glide) both;
      }

      .low {
        position: absolute;
        inset: auto calc(var(--safe-r) + var(--s4)) calc(6rem + var(--safe-b)) calc(var(--safe-l) + var(--s4));
        display: flex;
        justify-content: center;
      }

      .low p {
        padding: 0.625rem 1.375rem;
        border-radius: 1.5rem;
        font-size: var(--t-md);
        font-weight: 600;
        line-height: 1.4;
        overflow-wrap: anywhere;
        text-wrap: balance;
        text-align: center;
        --glass: 0;
        opacity: 0;
        transform: translateY(0.75rem);
        transition:
          --glass 280ms var(--ease),
          opacity 280ms var(--ease),
          transform 520ms var(--glide);
      }

      .low p.on {
        --glass: var(--banner, 1);
        opacity: var(--banner, 1);
        transform: none;
      }

      @keyframes lift {
        from {
          opacity: 0;
          transform: translateY(1.5rem);
        }
      }

      @keyframes pass {
        0%,
        78% {
          opacity: 1;
        }
        100% {
          opacity: 0;
        }
      }
    `,
  ]
}

declare global {
  interface HTMLElementTagNameMap {
    'sf-banner': SfBanner
  }
}
