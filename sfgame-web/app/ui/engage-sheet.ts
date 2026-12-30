import { LitElement, css, html, nothing } from 'lit'
import { customElement, property, state } from 'lit/decorators.js'
import { fb } from '../core/feedback.ts'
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
import { base, buttons } from './shared-styles.ts'
import { iconCheck, iconCoin, iconFavorite, iconNext, iconThumbUp, iconUser } from './icons.ts'
import './sheet'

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

  protected override render() {
    const available = this.availablePoints()
    const canUnlock = available >= this.cost
    const busy = this.loading || this.pending
    return html`
      <sf-sheet label=${`「${this.levelName}」还没解锁`} @close=${() => this.dispatchEvent(new Event('close'))}>
        <p class="tip"><b>通过前一关</b>，这一关就会自动打开。</p>
        ${
          isToyHost()
            ? html`
                <p class="tip">想现在就玩？支持一下作者，每做一件得 1 分，${this.cost} 分解锁一关。</p>
                <div class="rows">
                  ${ROWS.map((row) => {
                    const hit = this.state[row.kind]
                    return html`
                      <button class=${hit ? 'hit' : ''} @click=${() => this.onRow(row)}>
                        ${ENGAGE_ICON[row.kind]}<b>${ENGAGE_LABEL[row.kind]}</b>
                        <span>${hit ? html`已完成${iconCheck}` : html`去看看${iconNext}`}</span>
                      </button>
                    `
                  })}
                </div>
                <div class="actions">
                  <button class="btn" @click=${this.onRefresh} ?disabled=${busy}>
                    ${busy ? '查询中…' : `我有 ${available} 分，刷新`}
                  </button>
                  <button class="btn primary" @click=${this.onUnlock} ?disabled=${busy || !canUnlock || this.done}>
                    ${this.done ? '已解锁' : canUnlock ? '解锁' : '分数不够'}
                  </button>
                </div>
              `
            : nothing
        }
      </sf-sheet>
    `
  }

  static styles = [
    base,
    buttons,
    css`
      .tip + .tip {
        margin-top: var(--s2);
      }

      .tip b {
        color: var(--ink);
      }

      .tip {
        line-height: 1.6;
        color: var(--ink-2);
      }

      .rows {
        display: grid;
        gap: var(--s2);
        margin-top: var(--s4);
      }

      .rows button {
        display: flex;
        align-items: center;
        gap: var(--s3);
        min-height: 3.25rem;
        padding: 0 var(--s4);
        border-radius: 1.25rem;
        background: var(--fill);
      }

      .rows b {
        flex: 1;
        text-align: left;
        font-size: var(--t-md);
      }

      .rows span {
        display: flex;
        align-items: center;
        gap: var(--s1);
        font-size: var(--t-sm);
        font-weight: 600;
        color: var(--ink-2);
      }

      .rows span .icon {
        width: 1rem;
        height: 1rem;
      }

      .hit span {
        color: var(--accent-text);
      }

      .actions {
        display: flex;
        gap: var(--s2);
        margin-top: var(--s4);
      }

      .actions .btn {
        flex: 1;
      }
    `,
  ]
}

declare global {
  interface HTMLElementTagNameMap {
    'sf-engage-sheet': SfEngageSheet
  }
}
