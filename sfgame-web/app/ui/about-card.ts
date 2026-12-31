import { t } from './messages.ts'
import { LitElement, css, html, nothing, type TemplateResult } from 'lit'
import { customElement, state } from 'lit/decorators.js'
import { author, version } from '../../package.json'
import { LEVELS } from '../game/levels.ts'
import { countStars } from '../game/stars.ts'
import { progress } from '../game/progress.ts'
import { formatTime } from '../game/timer.ts'
import { AUTHOR_SPACE_URL, AUTHOR_UID } from '../toy/engage.ts'
import { isToyHost, toyCall, toyQuery, toyNavigateSpace } from '../toy/sdk.ts'
import { fb } from '../core/feedback.ts'
import { base, rows } from './shared-styles.ts'
import { iconFeather, iconGlobe, iconHeart, iconKeyboard, iconHistory, iconNext, iconPlay, iconUser } from './icons.ts'
import { logo } from './logo.ts'
import { PROMO_VIDEO_URL, onPromoClick } from './promo.ts'
import './changelog.ts'

const credits = () => [
  ['Lit', 'Lit', 'BSD-3-Clause'],
  ['Three.js', 'three.js', 'MIT'],
  [t.liquid, 'bilalgursen/liquid-glass', 'MIT'],
  [t.frosted, 'unzoid/liquid-glass', 'MIT'],
  [t.font, t.fontName, 'OFL'],
]

const keys = (): [string, string[]][] => [
  [t.placeKeys, ['1', '2']],
  [t.pauseKeys, [t.space, 'P']],
  [t.restart, ['R']],
  [t.rateKeys, ['[', ']']],
  [t.muteKeys, ['M']],
  [t.undoKeys, ['Ctrl/⌘ Z', 'Ctrl/⌘ ⇧ Z']],
  [t.homeKeys, ['Esc']],
]

const go = html`<span class="go">${iconNext}</span>`

@customElement('sf-about-card')
export class SfAboutCard extends LitElement {
  @state() private toyAuthor: ToySDK.Profile | null = null
  @state() private player: ToySDK.Profile | null = null
  @state() private playerMissed = false
  @state() private playerPending = false

  private revealPlayer = () => {
    if (this.player || this.playerPending) return
    fb.uiClick()
    this.playerPending = true
    void toyCall((t) => t.getUserProfile()).then((r) => {
      this.playerPending = false
      this.playerMissed = r === null
      if (r) this.player = r
    })
  }

  private onAuthor = (e: MouseEvent) => {
    if (!isToyHost()) return
    e.preventDefault()
    void toyNavigateSpace(AUTHOR_UID).then((ok) => {
      if (!ok) window.open(AUTHOR_SPACE_URL, '_blank', 'noopener')
    })
  }

  override connectedCallback() {
    super.connectedCallback()
    if (!isToyHost()) return
    void toyQuery((t) => t.getAuthorProfile()).then((r) => {
      if (r && r.status === 'ok' && r.data) this.toyAuthor = r.data
    })
  }

  protected override render() {
    return html`
      <div class="identity">
        <div class="hero">
          ${logo()}
          <p>${t.story}</p>
        </div>
        ${this.renderJourney()}
        <p class="lead">${t.intro}</p>
      </div>
      <div class="links">
        <div class="rows">
          <a class="row" href=${PROMO_VIDEO_URL} target="_blank" rel="noopener" @click=${onPromoClick}>
            ${iconPlay}<span class="text">${t.watch}</span>${go}
          </a>
          ${this.renderKeys()} ${this.renderMore(iconHistory, t.history, html`<sf-changelog></sf-changelog>`)}
        </div>
        <div class="rows">
          ${this.renderAuthor()} ${this.renderMore(iconFeather, t.inspiration, html`<p>${t.physics}</p>`)}
          ${this.renderMore(
            iconHeart,
            t.credits,
            html`<dl>
              ${credits().map(
                ([what, name, license]) =>
                  html`<dt>${what}</dt>
                    <dd><span>${name}</span><small>${license}</small></dd>`,
              )}
            </dl>`,
          )}
          <a class="row" href="./licenses.txt" target="_blank" rel="noopener"
            >${iconGlobe}<span class="text">${t.licenses}</span>${go}</a
          >
        </div>
      </div>
      <p class="fine">${t.version} ${version.split('-')[0]}<i></i>© ${new Date().getFullYear()} ${author.name}</p>
    `
  }

  private renderMore(icon: TemplateResult, name: string, content: TemplateResult) {
    return html`
      <details>
        <summary class="row">${icon}<span class="text">${name}</span>${go}</summary>
        <div class="inside">${content}</div>
      </details>
    `
  }

  private renderKeys() {
    if (!matchMedia('(any-hover: hover)').matches) return nothing
    return this.renderMore(
      iconKeyboard,
      t.keys,
      html`<dl class="keys">
        ${keys().map(
          ([name, keys]) =>
            html`<dt>${name}</dt>
              <dd>${keys.map((k) => html`<kbd>${k}</kbd>`)}</dd>`,
        )}
      </dl>`,
    )
  }

  private renderAuthor() {
    const a = this.toyAuthor
    return html`
      <a class="row" href=${AUTHOR_SPACE_URL} target="_blank" rel="noopener" @click=${this.onAuthor}>
        ${a?.avatar ? html`<img src=${a.avatar} alt="" />` : iconUser}
        <span class="text">${a?.nickname ?? author.name}</span><small>${t.author}</small>${go}
      </a>
    `
  }

  private renderJourney() {
    const best = LEVELS.map((l) => progress.best(l.id)).filter((b) => b !== undefined)
    const stars = best.reduce((n, b) => n + countStars(b.stars), 0)
    const total = best.reduce((n, b) => n + b.total, 0)
    return html`
      <section class="rows" style="--rule: 0px" aria-label=${t.journey}>
        ${isToyHost() ? this.renderPlayer() : nothing}
        <ul>
          <li>
            <b>${best.length}<small>/${LEVELS.length}</small></b
            >${t.levelsCleared}
          </li>
          <li>
            <b>${stars}<small>/${LEVELS.length * 3}</small></b
            >${t.starsEarned}
          </li>
          <li><b>${best.length > 0 ? formatTime(total) : '—'}</b>${t.bestSum}</li>
        </ul>
      </section>
    `
  }

  private renderPlayer() {
    if (this.player)
      return html`<div class="row">
        ${this.player.avatar ? html`<img src=${this.player.avatar} alt="" />` : iconUser}
        <span class="text">${this.player.nickname}</span>
      </div>`
    const label = this.playerPending ? t.loading : this.playerMissed ? t.missed : t.profile
    return html`<button class="row" ?disabled=${this.playerPending} @click=${this.revealPlayer}>
      ${iconUser}<span class="text">${label}</span>${go}
    </button>`
  }

  static styles = [
    base,
    rows,
    css`
      :host,
      .identity,
      .links {
        display: grid;
        align-content: start;
        grid-template-columns: minmax(0, 1fr);
        gap: var(--s4);
      }

      .hero {
        display: grid;
        justify-items: center;
        gap: var(--s2);
        padding: 0 var(--s4) var(--s2);
        text-wrap: balance;
        line-height: 1.45;
        font-size: var(--t-md);
        font-weight: 600;
        text-align: center;
      }

      .logo {
        height: clamp(4rem, 10vh, 6rem);
        height: clamp(4rem, 10dvh, 6rem);
        fill: var(--ink);
      }

      .logo .rim {
        display: none;
      }

      .logo .face .fire {
        fill: var(--hot-bright);
      }

      section ul {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        padding: var(--s4) 0;
      }

      section li {
        display: grid;
        justify-items: center;
        grid-template-rows: auto 1fr;
        gap: var(--s1);
        text-align: center;
        text-wrap: balance;
        line-height: 1.35;
        font-size: var(--t-sm);
        color: var(--ink-2);
      }

      section li + li {
        border-left: 1px solid var(--line);
      }

      section b {
        font-size: clamp(var(--t-lg), 5vw, 1.5rem);
        line-height: 1.3;
        color: var(--ink);
        font-variant-numeric: tabular-nums;
      }

      section b small {
        font-size: var(--t-sm);
        font-weight: 600;
        color: var(--ink-2);
      }

      .lead {
        padding: 0 var(--s4);
        font-size: var(--t-md);
        line-height: 1.75;
        color: var(--ink-2);
        text-wrap: pretty;
      }

      .row img {
        border-radius: 50%;
      }

      dl {
        display: grid;
        grid-template-columns: minmax(0, auto) minmax(0, 1fr);
        gap: var(--s2) var(--s5);
        margin: 0;
        align-items: baseline;
      }

      dd {
        display: flex;
        flex-wrap: wrap;
        align-items: baseline;
        justify-content: space-between;
        gap: 0 var(--s3);
        margin: 0;
        color: var(--ink);
        overflow-wrap: anywhere;
      }

      dd small {
        font-size: var(--t-xs);
        color: var(--ink-2);
      }

      .keys dd {
        justify-content: flex-end;
        gap: var(--s1);
      }

      kbd {
        min-width: 1.875rem;
        padding: 0.0625rem 0.5rem;
        border-radius: 0.5rem;
        background: var(--fill);
        box-shadow: inset 0 0 0 1px var(--line);
        font: inherit;
        font-weight: 600;
        text-align: center;
        white-space: nowrap;
      }

      .fine {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: var(--s2);
        font-size: var(--t-sm);
        color: var(--ink-2);
      }

      @media (max-width: 400px) {
        section li {
          font-size: var(--t-xs);
        }

        .inside {
          padding-left: var(--s4);
        }

        dl {
          gap: var(--s2) var(--s3);
        }
      }

      @media (min-width: 860px) {
        :host {
          grid-template-columns: minmax(0, 1.08fr) minmax(0, 1fr);
          grid-template-rows: auto 1fr;
          column-gap: var(--s6);
        }

        .identity {
          padding-top: var(--s2);
          gap: var(--s5);
        }

        .hero {
          padding: 0;
        }

        .logo {
          height: 5.5rem;
        }

        .links {
          grid-area: 1 / 2 / 3 / 3;
        }

        .lead {
          padding: 0 var(--s2);
          text-wrap: balance;
        }

        .fine {
          align-self: start;
          justify-content: flex-start;
          padding-left: var(--s2);
        }
      }

      @media (max-height: 600px) and (min-width: 860px) {
        .identity {
          padding-top: 0;
          gap: var(--s4);
        }

        .logo {
          height: 4rem;
        }

        section ul {
          padding-block: var(--s3);
        }

        .lead {
          line-height: var(--leading);
          text-wrap: pretty;
        }
      }

      @media (max-height: 600px) and (min-width: 500px) and (max-width: 859px) {
        .hero {
          display: flex;
          justify-content: center;
          gap: var(--s4);
          align-items: center;
          text-align: left;
          padding-bottom: 0;
        }

        .logo {
          flex: none;
          height: 3.25rem;
        }

        section ul {
          padding-block: var(--s3);
        }
      }

      .fine i {
        width: 0.1875rem;
        height: 0.1875rem;
        border-radius: 50%;
        background: currentColor;
      }
    `,
  ]
}

declare global {
  interface HTMLElementTagNameMap {
    'sf-about-card': SfAboutCard
  }
}
