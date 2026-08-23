import { LitElement, css, html } from 'lit'
import { customElement, property, state } from 'lit/decorators.js'
import { fb } from '../core/feedback.ts'
import { AUTHOR_SPACE_URL, AUTHOR_UID, ENGAGE_LABEL, ENGAGE_VIDEOS, EMPTY_ENGAGE, engagePoints, fetchEngageState, type EngageKind, type EngageState } from '../toy/engage.ts'
import { isToyHost, toyNavigateSpace, toyNavigateVideo } from '../toy/sdk.ts'
import { boxReset, buttonReset } from './shared-styles.ts'
import { iconHeart, iconStar, iconThumbUp, iconUser } from './icons.ts'

const ENGAGE_ICON: Record<EngageKind, typeof iconUser> = {
  follow: iconUser,
  like: iconThumbUp,
  coin: iconHeart,
  favorite: iconStar,
}

// 引导互动行：follow 跳作者空间，其余跳对应视频；点击跳转让玩家操作，返回自动重取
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
    // 携带实时互动数，供父组件做原子判定落盘（commitUnlock 内聚校验）
    this.dispatchEvent(new CustomEvent<{ id: string; points: number }>('unlock', {
      detail: { id: this.levelId, points: engagePoints(this.state) },
    }))
  }

  private onClose = () => {
    this.dispatchEvent(new Event('close'))
  }

  private onRow = (row: { kind: EngageKind; bvid: string }) => {
    if (!isToyHost()) return
    fb.uiClick()
    // 跳转平台让玩家互动；navigate 需手势内调用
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

  // 玩家跳转去互动再返回，页面重现时自动刷新积分——免手动点「刷新」
  private onVisibility = () => {
    if (document.visibilityState === 'visible') this.refresh(false)
  }

  private onRefresh = () => this.refresh(true)

  private refreshSeq = 0

  // busy = 手动刷新（按钮转「获取中…」）；静默刷新不惊扰
  private refresh(busy: boolean) {
    if (busy) this.pending = true
    const seq = ++this.refreshSeq
    void fetchEngageState().then((s) => {
      if (seq !== this.refreshSeq) return // 丢弃过期结果，仅最新一次生效
      this.state = s
      this.loading = false
      this.pending = false
    })
  }

  // 可用积分 = 已完成互动数 − 已消耗积分（父组件传 usedPoints，消除对单例的隐式依赖）
  private availablePoints(): number {
    return Math.max(0, engagePoints(this.state) - this.usedPoints)
  }

  protected override render() {
    const available = this.availablePoints()
    const canUnlock = available >= this.cost
    return html`
      <div class="scrim" @click=${this.onClose}>
        <div class="card" role="dialog" aria-modal="true" aria-label="解锁关卡" @click=${(e: Event) => e.stopPropagation()}>
          <h2>解锁「${this.levelName}」</h2>
          <p class="tip">给作者一点鼓励，即可积分解锁任意关卡～</p>
          ${isToyHost()
            ? html`
                <div class="points">
                  <span class="points-num">${this.loading ? '…' : available}</span>
                  <span class="points-label">可用积分 · 解锁需 ${this.cost} 分</span>
                </div>

                <div class="rows">
                  ${ROWS.map((row) => {
                    const hit = this.state[row.kind]
                    return html`
                      <button class="row ${hit ? 'hit' : ''}" @click=${() => this.onRow(row)}>
                        <span class="row-icon">${ENGAGE_ICON[row.kind]}</span>
                        <span class="row-label">${ENGAGE_LABEL[row.kind]}</span>
                        <span class="row-state">${hit ? '已完成' : '去互动'}</span>
                      </button>
                    `
                  })}
                </div>

                <div class="actions">
                  <button class="ghost" @click=${this.onRefresh} ?disabled=${this.pending || this.loading}>
                    ${this.pending || this.loading ? '获取中…' : '刷新积分'}
                  </button>
                  <button class="primary" @click=${this.onUnlock} ?disabled=${this.loading || !canUnlock || this.done}>
                    ${this.done ? '已解锁' : this.loading ? '获取中…' : canUnlock ? '解锁' : '积分不足'}
                  </button>
                </div>
              `
            : html`<p class="tip">互动解锁仅在B站内可用，请从B站进入本游戏。</p>`}
        </div>
      </div>
    `
  }

  static styles = [
    boxReset,
    buttonReset,
    css`
      :host {
        display: block;
      }

      .scrim {
        position: fixed;
        inset: 0;
        z-index: 40;
        display: flex;
        padding: calc(var(--page-pad-y) + env(safe-area-inset-top, 0px))
          calc(var(--page-pad-x) + env(safe-area-inset-right, 0px))
          calc(var(--page-pad-y) + env(safe-area-inset-bottom, 0px))
          calc(var(--page-pad-x) + env(safe-area-inset-left, 0px));
        background: var(--scrim);
        animation: fade 200ms ease-out;
      }

      .card {
        width: 100%;
        max-width: var(--maxw-dialog);
        margin: auto;
        padding: var(--sp-4) var(--sp-5);
        background: var(--card);
        backdrop-filter: var(--blur-glass);
        -webkit-backdrop-filter: var(--blur-glass);
        border: 1px solid rgba(255, 255, 255, 0.7);
        border-radius: var(--r-xl);
        corner-shape: squircle;
        box-shadow: var(--shadow-overlay);
        animation: pop 280ms cubic-bezier(0.3, 1.35, 0.5, 1);
      }

      h2 {
        margin: 0;
        font-size: 1.125rem;
        font-weight: 700;
        text-align: center;
      }

      .tip {
        margin: var(--sp-1-5) 0 var(--sp-3);
        font-size: 0.75rem;
        line-height: 1.6;
        color: var(--ink-soft);
        text-align: center;
      }

      .points {
        display: flex;
        align-items: baseline;
        justify-content: center;
        gap: var(--sp-1-5);
        margin: 0 0 var(--sp-3);
        font-size: 0.875rem;
        color: var(--ink-soft);
      }

      .points-num {
        font-variant-numeric: tabular-nums;
        font-weight: 600;
        color: var(--ink);
      }

      .rows {
        display: flex;
        flex-direction: column;
        gap: var(--sp-2);
      }

      .row {
        display: flex;
        align-items: center;
        gap: var(--sp-3);
        width: 100%;
        padding: var(--sp-2-5) var(--sp-3);
        text-align: left;
        background: rgba(255, 253, 248, 0.66);
        border: 1px solid var(--glass-line);
        border-radius: var(--r-md);
        corner-shape: squircle;
        transition: transform 100ms ease-out, background 120ms ease-out;
      }

      .row.hit {
        background: rgba(47, 191, 113, 0.1);
        border-color: rgba(47, 191, 113, 0.3);
      }

      .row-icon {
        flex: none;
        display: flex;
        color: var(--ink-soft);
      }

      .row.hit .row-icon {
        color: var(--goal);
      }

      .row-icon svg {
        width: var(--icon-md);
        height: var(--icon-md);
      }

      .row-label {
        flex: 1;
        font-size: 0.875rem;
        font-weight: 600;
      }

      .row-state {
        flex: none;
        font-size: 0.75rem;
        font-weight: 600;
        color: var(--ink-soft);
      }

      .row.hit .row-state {
        color: var(--goal);
      }

      .actions {
        display: flex;
        gap: var(--sp-3);
        margin-top: var(--sp-4);
      }

      button {
        flex: 1;
        padding: var(--sp-2-5) var(--sp-4);
        font-size: 0.875rem;
        font-weight: 600;
        border-radius: var(--r-md);
        corner-shape: squircle;
        transition: transform 100ms ease-out, background 120ms ease-out;
      }

      button:disabled {
        opacity: 0.5;
        cursor: default;
      }

      .ghost {
        color: var(--ink-soft);
        background: rgba(61, 52, 39, 0.05);
      }

      .ghost:hover {
        background: rgba(61, 52, 39, 0.1);
      }

      .primary {
        color: #fff;
        background: linear-gradient(180deg, #ff7a52, #ff5a3c);
        box-shadow: 0 6px 16px rgba(255, 90, 60, 0.35);
      }

      .primary:disabled {
        background: var(--ink-wash);
        color: var(--ink-soft);
        box-shadow: none;
      }

      @keyframes fade {
        from {
          opacity: 0;
        }
      }

      @keyframes pop {
        from {
          opacity: 0;
          transform: scale(0.9);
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
