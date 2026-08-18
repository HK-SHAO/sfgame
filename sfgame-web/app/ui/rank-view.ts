import { LitElement, css, html, nothing } from 'lit'
import { customElement, state } from 'lit/decorators.js'
import { TOY_BOARDS, formatBoardScore } from '../toy/rank.ts'
import { isToyHost, toyCall, toySdk } from '../toy/sdk.ts'
import { iconBack, iconTrophy } from './icons.ts'
import { artBg, boxReset, buttonReset, card, pageShell } from './shared-styles.ts'

type Period = 'all' | 'month' | 'week' | 'day'

const PERIODS: ReadonlyArray<{ key: Period; name: string }> = [
  { key: 'all', name: '总榜' },
  { key: 'month', name: '月' },
  { key: 'week', name: '周' },
  { key: 'day', name: '日' },
]

const LIST_LIMIT = 50

@customElement('sf-rank')
export class SfRank extends LitElement {
  @state() private boardKey = TOY_BOARDS[0].key
  @state() private period: Period = 'all'
  @state() private items: ToySDK.RankItem[] | null = null
  @state() private myRank: ToySDK.MyRankResp | null = null
  @state() private sdkReady = false
  @state() private loading = false
  private gen = 0

  private onBack = () => this.dispatchEvent(new CustomEvent('back'))

  override connectedCallback() {
    super.connectedCallback()
    void toySdk().then((sdk) => {
      this.sdkReady = sdk !== null
      if (sdk) this.reload()
    })
  }

  private get board() {
    return TOY_BOARDS.find((b) => b.key === this.boardKey) ?? TOY_BOARDS[0]
  }

  private pickBoard(key: (typeof TOY_BOARDS)[number]['key']) {
    if (key === this.boardKey) return
    this.boardKey = key
    this.reload()
  }

  private pickPeriod(p: Period) {
    if (p === this.period) return
    this.period = p
    this.reload()
  }

  private reload() {
    const gen = ++this.gen
    this.loading = true
    this.items = null
    this.myRank = null
    const req = { board: this.board.board, period: this.period }
    void Promise.all([
      toyCall((t) => t.getRankList({ ...req, limit: LIST_LIMIT })),
      toyCall((t) => t.getMyRank(req)),
    ]).then(([items, mine]) => {
      if (gen !== this.gen) return
      this.items = items
      this.myRank = mine
      this.loading = false
    })
  }

  protected override render() {
    return html`
      <main class="page">
        <header class="bar">
          <div class="bar-inner">
            <button class="icon-btn" @click=${this.onBack} aria-label="返回">${iconBack}</button>
            <div class="head-text">
              <h1>排行榜</h1>
            </div>
          </div>
        </header>

        ${!isToyHost()
          ? html`<section class="card"><p class="empty">${iconTrophy}<span>排行榜仅在 B站 Toy 环境可用</span></p></section>`
          : html`
              <nav class="tabs boards" aria-label="榜位">
                ${TOY_BOARDS.map((b) =>
                  html`<button
                    class="tab ${b.key === this.boardKey ? 'active' : ''}"
                    aria-pressed=${b.key === this.boardKey}
                    @click=${() => this.pickBoard(b.key)}
                  >
                    <span class="tname">${b.name}</span>
                    <span class="tdesc">${b.desc}</span>
                  </button>`,
                )}
              </nav>
              <nav class="tabs periods" aria-label="周期">
                ${PERIODS.map((p) =>
                  html`<button
                    class="tab pill ${p.key === this.period ? 'active' : ''}"
                    aria-pressed=${p.key === this.period}
                    @click=${() => this.pickPeriod(p.key)}
                  >
                    ${p.name}
                  </button>`,
                )}
              </nav>

              ${this.renderMine()}

              <section class="card list">
                ${this.loading
                  ? html`<p class="empty"><span>加载中…</span></p>`
                  : this.items === null || !this.sdkReady
                    ? html`<p class="empty"><span>榜单暂不可用，请稍后再试</span></p>`
                    : this.items.length === 0
                      ? html`<p class="empty">${iconTrophy}<span>还没有人上榜，快去通关抢首名</span></p>`
                      : this.items.map((it) => this.renderRow(it))}
              </section>
              <p class="note">刷新纪录时自动上报当前榜单</p>
            `}
      </main>
    `
  }

  private renderMine() {
    if (this.loading) return nothing
    const fmt = (score: number) => formatBoardScore(this.board.key, score)
    if (this.myRank === null) {
      return html`<section class="mine"><span>登录 B站账号后，新纪录会自动上榜，并可在此查看自己的名次</span></section>`
    }
    return html`<section class="mine self">
      <b>我的名次</b>
      ${this.myRank.ranked
        ? html`<span>第 ${this.myRank.rank} 名 · ${fmt(this.myRank.score)}</span>`
        : html`<span>尚未上榜</span>`}
    </section>`
  }

  private renderRow(it: ToySDK.RankItem) {
    const medal = it.rank <= 3 ? ` m${it.rank}` : ''
    return html`
      <div class="row${medal}">
        <span class="rank${medal}">${it.rank}</span>
        ${it.avatar
          ? html`<img class="avatar" src=${it.avatar} alt="" loading="lazy" />`
          : html`<span class="avatar blank" aria-hidden="true"></span>`}
        <span class="nick">${it.nickname}</span>
        <span class="score">${formatBoardScore(this.board.key, it.score)}</span>
      </div>
    `
  }

  static styles = [
    boxReset,
    buttonReset,
    pageShell,
    artBg,
    card,
    css`
      :host {
        display: block;
        height: 100%;
        color: var(--ink);
      }

      .tabs {
        display: flex;
        gap: var(--sp-2);
        max-width: var(--maxw-card);
        margin: 0 auto var(--sp-3);
      }

      .tab {
        border-radius: var(--r-lg);
        corner-shape: squircle;
        background: rgba(255, 255, 255, 0.4);
        backdrop-filter: var(--blur-glass);
        -webkit-backdrop-filter: var(--blur-glass);
        border: 1px solid rgba(255, 255, 255, 0.7);
        color: var(--ink-soft);
        transition: background 140ms ease-out, color 140ms ease-out, box-shadow 140ms ease-out;
      }

      .tab.active {
        background: var(--card);
        color: var(--ink);
        box-shadow: 0 0.25rem 0.875rem rgba(61, 52, 39, 0.09);
      }

      .boards .tab {
        flex: 1;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 1px;
        padding: var(--sp-2) var(--sp-2);
      }

      .boards .tname {
        font-size: 0.9375rem;
        font-weight: 700;
        letter-spacing: 0.04em;
      }

      .boards .tdesc {
        font-size: 0.6875rem;
        opacity: 0.8;
      }

      .periods {
        justify-content: center;
      }

      .periods .tab.pill {
        padding: var(--sp-1-5) var(--sp-4);
        border-radius: var(--r-pill);
        font-size: 0.8125rem;
        font-weight: 600;
      }

      .mine {
        max-width: var(--maxw-card);
        margin: 0 auto var(--sp-3);
        padding: var(--sp-3) var(--sp-4);
        font-size: 0.8125rem;
        line-height: 1.6;
        color: var(--ink-soft);
        text-align: center;
        background: rgba(255, 253, 248, 0.55);
        backdrop-filter: var(--blur-glass);
        -webkit-backdrop-filter: var(--blur-glass);
        border: 1px solid var(--glass-line);
        border-radius: var(--r-lg);
        corner-shape: squircle;
      }

      .mine.self {
        display: flex;
        justify-content: center;
        align-items: center;
        gap: var(--sp-3);
        color: var(--ink);
        font-variant-numeric: tabular-nums;
      }

      .list {
        padding: var(--sp-2);
      }

      .row {
        display: flex;
        align-items: center;
        gap: var(--sp-3);
        padding: var(--sp-2) var(--sp-2-5);
        border-radius: var(--r-md);
        corner-shape: squircle;
      }

      .row + .row {
        border-top: 1px solid rgba(61, 52, 39, 0.06);
      }

      .rank {
        flex: none;
        width: 2rem;
        text-align: center;
        font-size: 0.875rem;
        font-weight: 700;
        font-variant-numeric: tabular-nums;
        color: var(--ink-soft);
      }

      .rank.m1 {
        color: #d99a06;
      }

      .row.m1 .nick {
        font-weight: 700;
        color: #a9720a;
      }

      .rank.m2 {
        color: #7f8ea1;
      }

      .row.m2 .nick {
        font-weight: 700;
        color: #67788d;
      }

      .rank.m3 {
        color: #bd6f32;
      }

      .row.m3 .nick {
        font-weight: 700;
        color: #a05a24;
      }

      @supports ((background-clip: text) or (-webkit-background-clip: text)) {
        .rank.m1,
        .rank.m2,
        .rank.m3 {
          font-size: 1.0625rem;
          background-clip: text;
          -webkit-background-clip: text;
          color: transparent;
        }

        .rank.m1 {
          background-image: linear-gradient(165deg, #ffe27a, #f7a600 55%, #ffcf48);
        }

        .rank.m2 {
          background-image: linear-gradient(165deg, #f6f9fd, #9fb0c4 55%, #e3eaf3);
        }

        .rank.m3 {
          background-image: linear-gradient(165deg, #ffc392, #cf6f2c 55%, #f5a468);
        }
      }

      .avatar {
        flex: none;
        width: 2rem;
        height: 2rem;
        border-radius: 50%;
        object-fit: cover;
        background: rgba(61, 52, 39, 0.08);
      }

      .avatar.blank {
        display: block;
      }

      .row.m1 .avatar {
        box-shadow:
          inset 0 0 0 2px rgba(255, 255, 255, 0.92),
          0 0 0 2px #f2a71b,
          0 0 0.75rem rgba(242, 167, 27, 0.5);
      }

      .row.m2 .avatar {
        box-shadow:
          inset 0 0 0 2px rgba(255, 255, 255, 0.92),
          0 0 0 2px #9fb0c4,
          0 0 0.75rem rgba(129, 148, 170, 0.45);
      }

      .row.m3 .avatar {
        box-shadow:
          inset 0 0 0 2px rgba(255, 255, 255, 0.92),
          0 0 0 2px #d0793a,
          0 0 0.75rem rgba(208, 121, 58, 0.45);
      }

      .nick {
        flex: 1;
        min-width: 0;
        font-size: 0.875rem;
        font-weight: 600;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .score {
        flex: none;
        font-size: 0.8125rem;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
        color: var(--ink-soft);
      }

      .empty {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: var(--sp-2-5);
        margin: 0;
        padding: var(--sp-6) var(--sp-4);
        font-size: 0.875rem;
        color: var(--ink-soft);
        text-align: center;
      }

      .empty svg {
        width: 1.5rem;
        height: 1.5rem;
        flex: none;
      }

      .note {
        max-width: max-content;
        margin: 0 auto var(--sp-2);
        padding: var(--sp-1-5) var(--sp-4);
        font-size: 0.75rem;
        line-height: 1.6;
        color: var(--ink-soft);
        text-align: center;
        background: rgba(255, 253, 248, 0.62);
        backdrop-filter: var(--blur-glass);
        -webkit-backdrop-filter: var(--blur-glass);
        border: 1px solid var(--glass-line);
        border-radius: var(--r-pill);
      }
    `,
  ]
}

declare global {
  interface HTMLElementTagNameMap {
    'sf-rank': SfRank
  }
}
