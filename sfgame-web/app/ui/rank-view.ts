import { t } from './messages.ts'
import { LitElement, css, html } from 'lit'
import { customElement, state } from 'lit/decorators.js'
import { TOY_BOARDS, formatBoardScore, type ToyBoardDef } from '../toy/rank.ts'
import { isToyHost } from '../toy/sdk.ts'
import { leaderboardReader } from '../toy/leaderboard.ts'
import { iconPlay, iconTrophy, iconUser } from './icons.ts'
import { TOY_URL } from './promo.ts'
import { base, buttons, rows, segments } from './shared-styles.ts'
import './page.ts'

type Period = 'all' | 'month' | 'week' | 'day'

const PERIODS: Period[] = ['all', 'month', 'week', 'day']

interface Shown {
  key: ToyBoardDef['key']
  items: ToySDK.RankItem[]
  total: number | null
  mine: ToySDK.MyRankResp | null
}

@customElement('sf-rank')
export class SfRank extends LitElement {
  @state() private boardKey = TOY_BOARDS[0].key
  @state() private period: Period = 'all'
  @state() private shown: Shown | null = null
  @state() private loading = true
  private gen = 0

  private read = leaderboardReader()
  private timer = 0
  override connectedCallback() {
    super.connectedCallback()
    if (isToyHost()) this.reload(true)
  }
  override disconnectedCallback() {
    this.gen++
    clearTimeout(this.timer)
    this.read = leaderboardReader()
    super.disconnectedCallback()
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

  private reload(immediate = false) {
    const gen = ++this.gen
    this.loading = true
    this.shown = null
    const { key, board } = this.board
    const period = this.period
    clearTimeout(this.timer)
    this.timer = window.setTimeout(
      () => {
        void this.read({ board, period }).then((result) => {
          if (gen !== this.gen) return
          this.shown = result ? { key, ...result } : null
          this.loading = false
        })
      },
      immediate ? 0 : 140,
    )
  }

  protected override render() {
    return html`
      <sf-page label=${t.leaderboards} @back=${() => this.dispatchEvent(new CustomEvent('back'))}>
        ${isToyHost() ? this.renderBoard() : this.renderAway()}
      </sf-page>
    `
  }

  private renderAway() {
    return html`<div class="empty">
      ${iconTrophy}
      <p>${t.hostOnly}</p>
      <a class="btn primary" href=${TOY_URL} target="_blank" rel="noopener">${iconPlay}${t.goPlay}</a>
    </div>`
  }

  private renderBoard() {
    const at = TOY_BOARDS.indexOf(this.board)
    const when = PERIODS.indexOf(this.period)
    return html`
      <nav class="seg" aria-label=${t.board} style=${`--at: ${at}; --n: ${TOY_BOARDS.length}`}>
        ${TOY_BOARDS.map(
          (b) =>
            html`<button aria-pressed=${b.key === this.boardKey} @click=${() => this.pickBoard(b.key)}>
              ${b.name}
            </button>`,
        )}
      </nav>
      <nav class="when" aria-label=${t.period} style=${`--at: ${when}`}>
        ${PERIODS.map((p) => html`<button aria-pressed=${p === this.period} @click=${() => this.pickPeriod(p)}>${t[p]}</button>`)}
      </nav>
      <p class="rule">${this.board.desc}${this.shown?.total ? html` <b>${t.players(this.shown.total)}</b>` : ''}</p>
      <div class="list ${this.loading ? 'busy' : ''}" aria-busy=${this.loading}>${this.renderList()}</div>
    `
  }

  private renderList() {
    const { shown } = this
    if (!shown)
      return html`<div class="empty">
        ${iconTrophy}
        <p>${this.loading ? t.loadingRanks : t.failedRanks}</p>
        ${this.loading ? '' : html`<button class="btn" @click=${() => this.reload(true)}>${t.refresh}</button>`}
      </div>`
    return html`
      ${this.renderMine(shown)}
      ${
        shown.items.length === 0
          ? html`<div class="empty">
              ${iconTrophy}
              <p>${t.emptyRanks}</p>
            </div>`
          : html`<ol class="rows">
              ${shown.items.map((it) => this.renderRow(it, shown.key))}
            </ol>`
      }
    `
  }

  private renderMine({ mine, key }: Shown) {
    if (mine?.ranked)
      return html`<p class="row mine">
        <b>${mine.rank}</b><span class="text">${t.myRank}</span><em>${formatBoardScore(key, mine.score)}</em>
      </p>`
    const need = t.rankNeed(key === 'stars' || key === 'progress' ? 0 : this.board.levelCount)
    return html`<p class="row mine">
      ${iconUser}<span class="text">${mine ? t.unranked : t.signIn}<small>${need}</small></span>
    </p>`
  }

  private renderRow(it: ToySDK.RankItem, key: ToyBoardDef['key']) {
    return html`
      <li class="row ${it.rank <= 3 ? `m${it.rank}` : ''}">
        <b>${it.rank}</b>
        ${it.avatar ? html`<img src=${it.avatar} alt="" loading="lazy" />` : html`<i>${iconUser}</i>`}
        <span class="text">${it.nickname}</span>
        <em>${formatBoardScore(key, it.score)}</em>
      </li>
    `
  }

  static styles = [
    base,
    buttons,
    rows,
    segments,
    css`
      :host {
        display: block;
        height: 100%;
      }

      .rule b {
        white-space: nowrap;
      }
      .seg button {
        font-size: var(--t-sm);
      }
      @media (max-width: 400px) {
        .seg button {
          font-size: var(--t-xs);
        }
      }
      .when {
        display: flex;
        justify-content: center;
        gap: var(--s2);
        margin-top: var(--s2);
      }

      .when button {
        position: relative;
        min-height: var(--tap);
        padding: 0 var(--s3);
        white-space: nowrap;
        font-weight: 600;
        color: var(--ink-2);
        transition: color 420ms var(--ease);
      }

      @media (max-width: 400px) {
        .when {
          gap: var(--s1);
        }

        .when button {
          padding: 0 var(--s2);
          font-size: var(--t-sm);
        }
      }

      .when button::after {
        content: '';
        position: absolute;
        inset: auto 30% 0.375rem;
        height: 0.1875rem;
        border-radius: var(--r-pill);
        background: var(--accent-text);
        opacity: 0;
        transform: scaleX(0.2);
        transition:
          opacity 320ms var(--glide),
          transform 420ms var(--glide);
      }

      .when button[aria-pressed='true'] {
        color: var(--ink);
      }

      .when button[aria-pressed='true']::after {
        opacity: 1;
        transform: none;
      }

      .rule {
        margin: var(--s2) 0 var(--s4);
        font-size: var(--t-sm);
        text-align: center;
        text-wrap: balance;
        color: var(--ink-2);
      }

      .list {
        transition: opacity 320ms var(--ease);
      }

      .busy {
        opacity: 0.5;
      }

      .row b {
        flex: none;
        display: grid;
        place-content: center;
        width: 2rem;
        height: 2rem;
        border-radius: 50%;
        font-variant-numeric: tabular-nums;
      }

      .m1 b {
        color: #2f1c00;
        background: #ffc23c;
      }

      .m2 b {
        color: #1d2935;
        background: #d3dce6;
      }

      .m3 b {
        color: #331703;
        background: #e9a878;
      }

      .row :is(img, i) {
        flex: none;
        display: grid;
        width: 2.125rem;
        height: 2.125rem;
        border-radius: 50%;
        background: var(--fill-2);
      }

      .row i .icon {
        width: 1.25rem;
        height: 1.25rem;
        margin: auto;
        opacity: 0.55;
      }

      li.row .text {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      em {
        flex: none;
        font-style: normal;
        font-weight: 700;
        font-variant-numeric: tabular-nums;
      }

      .mine {
        margin-bottom: var(--s3);
        border-radius: var(--r-group);
        background: var(--accent);
        color: #fff;
      }

      .mine > .icon {
        margin: 0 0.25rem;
      }

      .row.mine small {
        color: inherit;
      }

      .rows {
        --rule: 3.75rem;
      }

      .empty {
        display: grid;
        justify-items: center;
        gap: var(--s4);
        padding: var(--s6) var(--s4);
        font-size: var(--t-md);
        text-align: center;
        color: var(--ink-2);
      }

      .empty > .icon {
        width: 3.25rem;
        height: 3.25rem;
        color: var(--accent-text);
      }
    `,
  ]
}

declare global {
  interface HTMLElementTagNameMap {
    'sf-rank': SfRank
  }
}
