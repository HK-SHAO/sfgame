import { t } from './messages.ts'
import { LitElement, css, html, nothing } from 'lit'
import { customElement, property, state } from 'lit/decorators.js'
import { fb } from '../core/feedback.ts'
import { levelNo } from '../game/levels.ts'
import type { LevelDef } from '../game/types.ts'
import {
  AUTHOR_SPACE_URL,
  AUTHOR_UID,
  ENGAGE_LABEL,
  ENGAGE_VIDEOS,
  EMPTY_ENGAGE,
  engagePoints,
  fetchEngageState,
  type EngageKind,
  type EngageState,
} from '../toy/engage.ts'
import { isToyHost, toyNavigateSpace, toyNavigateVideo } from '../toy/sdk.ts'
import { base, buttons, rows } from './shared-styles.ts'
import { iconCheck, iconCoin, iconFavorite, iconNext, iconPlane, iconReset, iconThumbUp, iconUser } from './icons.ts'
import './sheet.ts'

const ENGAGE_ICON: Record<EngageKind, typeof iconUser> = {
  follow: iconUser,
  like: iconThumbUp,
  coin: iconCoin,
  favorite: iconFavorite,
}

const ROWS: Array<{ kind: EngageKind; bvid: string }> = [
  { kind: 'follow', bvid: '' },
  { kind: 'like', bvid: ENGAGE_VIDEOS[0].bvid },
  { kind: 'coin', bvid: ENGAGE_VIDEOS[0].bvid },
  { kind: 'favorite', bvid: ENGAGE_VIDEOS[1].bvid },
]

@customElement('sf-engage-sheet')
export class SfEngageSheet extends LitElement {
  @property({ attribute: false }) levelId = ''
  @property({ attribute: false }) levelName = ''
  @property({ attribute: false }) prior: LevelDef | undefined
  @property({ attribute: false }) next: LevelDef | undefined
  @property({ attribute: false }) cost = 1
  @property({ attribute: false }) usedPoints = 0
  @state() private state: EngageState = EMPTY_ENGAGE
  @state() private loading = true
  @state() private pending = false
  @state() private done = false

  private onUnlock = () => {
    if (this.done) return
    if (this.availablePoints() < this.cost) return
    this.done = true
    this.dispatchEvent(
      new CustomEvent<{ id: string; points: number }>('unlock', {
        detail: { id: this.levelId, points: engagePoints(this.state) },
      }),
    )
  }

  private onRow = (row: { kind: EngageKind; bvid: string }) => {
    if (!isToyHost()) return
    fb.uiClick()
    if (row.kind === 'follow') {
      void toyNavigateSpace(AUTHOR_UID).then((ok) => {
        if (!ok) window.open(AUTHOR_SPACE_URL, '_blank', 'noopener')
      })
    } else {
      void toyNavigateVideo(row.bvid).then((ok) => {
        if (!ok) window.open(`https://www.bilibili.com/video/${row.bvid}/`, '_blank', 'noopener')
      })
    }
  }

  override connectedCallback() {
    super.connectedCallback()
    this.loading = true
    this.refresh(false)
    document.addEventListener('visibilitychange', this.onVisibility)
  }

  override disconnectedCallback() {
    super.disconnectedCallback()
    document.removeEventListener('visibilitychange', this.onVisibility)
  }

  private onVisibility = () => {
    if (document.visibilityState === 'visible') this.refresh(false)
  }

  private onRefresh = () => this.refresh(true)

  private refreshSeq = 0

  private refresh(busy: boolean) {
    if (busy) this.pending = true
    const seq = ++this.refreshSeq
    void fetchEngageState().then((s) => {
      if (seq !== this.refreshSeq) return
      this.state = s
      this.loading = false
      this.pending = false
    })
  }

  private availablePoints(): number {
    return Math.max(0, engagePoints(this.state) - this.usedPoints)
  }

  private renderSupport(available: number) {
    return html`<div class="support">
      <h3>${t.support}</h3>
      <div class="rows">
        ${ROWS.map((row) => {
          const hit = this.state[row.kind]
          return html`
            <button class="row ${hit ? 'hit' : ''}" @click=${() => this.onRow(row)}>
              ${ENGAGE_ICON[row.kind]}<span class="text">${ENGAGE_LABEL[row.kind]}</span>
              <small>${hit ? t.done : t.visit}</small><span class="go">${hit ? iconCheck : iconNext}</span>
            </button>
          `
        })}
      </div>
      <p class="points">
        <span>${t.points(this.loading ? '…' : available, this.cost)}</span>
        <button @click=${this.onRefresh} ?disabled=${this.loading || this.pending}>
          ${iconReset}${this.pending ? t.checking : t.refresh}
        </button>
      </p>
    </div>`
  }

  protected override render() {
    const available = this.availablePoints()
    const affordable = isToyHost() && !this.loading && available >= this.cost
    const { prior } = this
    return html`
      <sf-sheet
        ?wide=${isToyHost()}
        label=${t.locked(this.levelName)}
        @close=${() => this.dispatchEvent(new Event('close'))}
      >
        <p class="tip">${prior ? t.prior(levelNo(prior.id), prior.name) : t.previous}</p>
        ${isToyHost() ? this.renderSupport(available) : nothing}
        <div slot="actions" class="actions">
          ${
            affordable
              ? html`<button class="btn primary" @click=${this.onUnlock} ?disabled=${this.done}>
                  ${this.done ? t.unlocked : t.unlock(this.cost)}
                </button>`
              : nothing
          }
          ${
            this.next
              ? html`<button class="btn ${affordable ? '' : 'primary'}" @click=${this.onPlay}>
                  ${iconPlane}${t.playLevel(levelNo(this.next.id))}
                </button>`
              : nothing
          }
        </div>
      </sf-sheet>
    `
  }

  private onPlay = () => {
    if (this.next) this.dispatchEvent(new CustomEvent('play', { detail: this.next.id }))
  }

  static styles = [
    base,
    buttons,
    rows,
    css`
      .tip {
        font-size: var(--t-md);
        line-height: var(--leading);
        color: var(--ink-2);
        text-wrap: pretty;
      }

      h3 {
        margin: var(--s4) 0 var(--s3);
        line-height: 1.4;
        font-size: var(--t-md);
      }

      .hit > :is(small, .go) {
        color: var(--accent-text);
        opacity: 1;
      }

      .points {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--s2);
        margin-top: var(--s1);
        padding-inline: var(--s2);
        font-size: var(--t-sm);
        line-height: 1.4;
        color: var(--ink-2);
      }

      .points b {
        color: var(--ink);
        font-variant-numeric: tabular-nums;
      }

      .points button {
        display: flex;
        align-items: center;
        gap: var(--s1);
        min-height: var(--tap);
        flex: none;
        font-weight: 600;
        color: var(--ink);
      }

      .points .icon {
        width: 1.125rem;
        height: 1.125rem;
      }

      .points button:disabled {
        opacity: 0.6;
      }

      .actions {
        display: grid;
        gap: var(--s2);
      }

      @media (max-height: 460px) and (min-width: 500px) {
        .points {
          margin: 0;
        }

        .actions {
          grid-auto-flow: column;
          grid-auto-columns: 1fr;
        }

        .rows {
          display: grid;
          grid-template-columns: 1fr 1fr;
        }

        .row {
          min-height: var(--tap);
        }

        .row:nth-child(2)::before {
          display: none;
        }

        h3 {
          margin: var(--s1) 0 var(--s2);
          font-size: var(--t-sm);
        }
      }
    `,
  ]
}

declare global {
  interface HTMLElementTagNameMap {
    'sf-engage-sheet': SfEngageSheet
  }
}
