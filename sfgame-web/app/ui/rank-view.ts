import { LitElement, css, html, nothing } from 'lit'
import { customElement, state } from 'lit/decorators.js'
import { TOY_BOARDS, formatBoardScore } from '../toy/rank.ts'
import { isToyHost, toyCall, toySdk } from '../toy/sdk.ts'
import { iconTrophy } from './icons.ts'
import { base } from './shared-styles.ts'
import './page'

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
      <sf-page label="排行榜" @back=${() => this.dispatchEvent(new CustomEvent('back'))}>
        ${isToyHost() ? this.renderBoard() : html`<p class="empty">${iconTrophy}<span>排行榜要在 B站「小玩具」里打开才能看</span></p>`}
      </sf-page>
    `
  }

  private renderBoard() {
    return html`
      <nav class="boards" aria-label="榜单">
        ${TOY_BOARDS.map(
          (b) =>
            html`<button aria-pressed=${b.key === this.boardKey} @click=${() => this.pickBoard(b.key)}>
              <b>${b.name}</b><small>${b.desc}</small>
            </button>`,
        )}
      </nav>
      <nav class="periods" aria-label="时间范围">
        ${PERIODS.map((p) => html`<button aria-pressed=${p.key === this.period} @click=${() => this.pickPeriod(p.key)}>${p.name}</button>`)}
      </nav>
      ${this.renderMine()} ${this.renderList()}
      <p class="note">打破纪录时，成绩会自动上榜</p>
    `
  }

  private renderList() {
    if (this.loading) return html`<p class="empty">加载中…</p>`
    if (this.items === null || !this.sdkReady) return html`<p class="empty">榜单暂时打不开，请稍后再试</p>`
    if (this.items.length === 0) return html`<p class="empty">${iconTrophy}<span>还没有人上榜，快去抢第一</span></p>`
    return html`<ol>
      ${this.items.map((it) => this.renderRow(it))}
    </ol>`
  }

  private renderMine() {
    if (this.loading) return nothing
    const mine = this.myRank
    if (mine === null) return html`<p class="mine">登录 B站账号后，新纪录会自动上榜</p>`
    return html`<p class="mine">
      <b>我的名次</b
      >${mine.ranked ? html`<span>第 ${mine.rank} 名 · ${formatBoardScore(this.board.key, mine.score)}</span>` : html`<span>还没上榜</span>`}
    </p>`
  }

  private renderRow(it: ToySDK.RankItem) {
    return html`
      <li class=${it.rank <= 3 ? `top m${it.rank}` : ''}>
        <b>${it.rank}</b>
        ${it.avatar ? html`<img src=${it.avatar} alt="" loading="lazy" />` : html`<i></i>`}
        <span>${it.nickname}</span>
        <em>${formatBoardScore(this.board.key, it.score)}</em>
      </li>
    `
  }

  static styles = [
    base,
    css`
      :host {
        display: block;
        height: 100%;
      }

      nav {
        display: flex;
        gap: var(--s1);
        margin-bottom: var(--s2);
        padding: 0.25rem;
        border-radius: 1.375rem;
        background: var(--fill);
      }

      nav button {
        flex: 1;
        display: grid;
        place-content: center;
        min-height: 2.75rem;
        padding: var(--s1) var(--s2);
        border-radius: 1.125rem;
        font-weight: 600;
        transition:
          background-color 420ms var(--ease),
          color 420ms var(--ease);
      }

      nav small {
        font-size: var(--t-xs);
        font-weight: 500;
      }

      nav button[aria-pressed='true'] {
        background: var(--accent);
        color: #fff;
      }

      .mine {
        display: flex;
        justify-content: space-between;
        gap: var(--s3);
        margin: var(--s3) 0;
        padding: var(--s3) var(--s4);
        border-radius: 1.375rem;
        background: var(--fill-2);
      }

      ol {
        margin: 0;
        padding: 0;
        list-style: none;
      }

      li {
        display: flex;
        align-items: center;
        gap: var(--s3);
        min-height: 3.375rem;
        border-bottom: 1px solid var(--line);
      }

      li b {
        display: grid;
        place-content: center;
        width: 2.125rem;
        height: 2.125rem;
        border-radius: 50%;
        font-variant-numeric: tabular-nums;
      }

      .top b {
        color: #2f1c00;
        background: #ffc23c;
      }

      .m2 b {
        background: #d3dce6;
      }

      .m3 b {
        background: #e9a878;
      }

      li :is(img, i) {
        flex: none;
        width: 2.125rem;
        height: 2.125rem;
        border-radius: 50%;
        background: var(--fill-2);
      }

      li span {
        flex: 1;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      li em {
        font-style: normal;
        font-weight: 700;
        font-variant-numeric: tabular-nums;
      }

      .empty {
        display: grid;
        justify-items: center;
        gap: var(--s3);
        padding: var(--s6) var(--s4);
        text-align: center;
        color: var(--ink-2);
      }

      .empty .icon {
        width: 2.75rem;
        height: 2.75rem;
        color: var(--accent-text);
      }

      .note {
        margin-top: var(--s3);
        font-size: var(--t-sm);
        line-height: 1.6;
        text-align: center;
        color: var(--ink-2);
      }
    `,
  ]
}

declare global {
  interface HTMLElementTagNameMap {
    'sf-rank': SfRank
  }
}
