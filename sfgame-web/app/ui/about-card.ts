import { LitElement, css, html, nothing } from 'lit'
import { customElement, state } from 'lit/decorators.js'
import { author, description, version } from '../../package.json'
import { LEVELS, levelHash } from '../game/levels.ts'
import { progress } from '../game/progress.ts'
import { formatTime } from '../game/timer.ts'
import { isToyHost, toyCall, toyNavigateVideo } from '../toy/sdk.ts'
import { fb } from '../core/feedback.ts'
import { boxReset, card, pillLink } from './shared-styles.ts'
import logoUrl from '../../assets/logo-title.webp?url'
import './changelog'

const PROMO_VIDEO_BVID = 'BV1RMgW6nE72'
const PROMO_VIDEO_URL = `https://www.bilibili.com/video/${PROMO_VIDEO_BVID}/`

function formatCount(n: number): string {
  if (n >= 10000) return `${(n / 10000).toFixed(1)}万`
  return String(n)
}

@customElement('sf-about-card')
export class SfAboutCard extends LitElement {
  @state() private toyAuthor: ToySDK.AuthorProfile | null = null
  @state() private player: ToySDK.UserProfileResp | null = null
  @state() private playerAsked = false
  @state() private playerPending = false

  private onVideoClick = (e: MouseEvent) => {
    if (!isToyHost()) return
    e.preventDefault()
    void toyNavigateVideo(PROMO_VIDEO_BVID).then((ok) => {
      if (!ok) window.open(PROMO_VIDEO_URL, '_blank', 'noopener')
    })
  }

  private revealPlayer = () => {
    if (this.player || this.playerAsked) return
    fb.uiClick()
    this.playerAsked = true
    this.playerPending = true
    void toyCall((t) => t.getUserProfile()).then((r) => {
      this.playerPending = false
      if (r) this.player = r
    })
  }

  private playStats(): { done: number; total: number } {
    let done = 0
    let total = 0
    for (const l of LEVELS) {
      const h = levelHash({ id: l.id })
      if (!h) continue
      const b = progress.best(h)
      if (b) {
        done++
        total += b.total
      }
    }
    return { done, total }
  }

  override connectedCallback() {
    super.connectedCallback()
    if (!isToyHost()) return
    void toyCall((t) => t.getAuthorProfile()).then((r) => {
      if (r && r.status === 'ok' && r.data) this.toyAuthor = r.data
    })
  }

  protected override render() {
    return html`
      <section class="card about">
        <img
          class="brand"
          src=${logoUrl}
          alt="烧风 · 太阳精灵 · 用温度创造风"
        />
        <p class="wip"><b>WIP: Game Feel and Level Tuning.</b></p>
        <sf-changelog></sf-changelog>
        <details class="intro">
          <summary>游戏介绍 <span class="caret" aria-hidden="true">›</span></summary>
          <p>烧风，一款关于风与温度的治愈解谜游戏。你是太阳精灵，在暖黄的手绘世界里，用温度创造风，护送纸飞机抵达远方。</p>
          <p>Shaofeng is a cozy puzzle game about wind and temperature. You are a sun spirit in a hand-drawn world of warm cream light, carrying a paper airplane home on wind you create.</p>
          <p>轻点地面放热源，长按放冷源：空气遇热上升、遇冷下沉，冷暖之间的压力差就是风。点击已放置的源可以随时移除。</p>
          <p>Tap to place a hot source, long-press for a cold one: warm air rises, cool air sinks, and the pressure between them becomes wind. Tap a placed source to remove it.</p>
          <p>风托起纸飞机，穿过山谷、绕过山峰，抵达绿色旗帜即通关。没有敌人，没有倒计时，只有风和你想去的方向。</p>
          <p>Your wind lifts the little paper plane over valleys and ridges to the green flag. No enemies, no countdown — just wind, and wherever you want to go.</p>
          <p>每一关都是一场物理小实验：燃烧的篝火、顺坡滑落的冷气、摇头的风扇、起伏的潮汐，还有初霜与灼原的极端气候，等待你读懂。</p>
          <p>Each level is a small physics experiment: crackling fires, cold air spilling downhill, swaying fans, breathing tides, and the extremes of frost and scorching heat — all waiting for you to read them.</p>
          <p>风的背后是真实流体模拟与严谨数学——从牛顿硬球物理可以推导出玻尔兹曼和 NS 方程。风不是魔法，而是温度的翻译。</p>
          <p>Behind the wind is a real fluid simulation and rigorous math — from Newtonian hard-sphere physics, the Boltzmann and Navier–Stokes equations follow. Wind is not magic; it is temperature, translated.</p>
          <p>这段旅程，从第一缕风到越过天堑，再到彩云满天。配上安静的钢琴与箫声，愿你玩得开心。</p>
          <p>A journey from the first breeze to the great divide and a sky full of color — accompanied by gentle piano and the xiao flute. Enjoy the flight.</p>
        </details>
        <details class="keys">
          <summary>快捷键 <span class="caret" aria-hidden="true">›</span></summary>
          <div class="keys-grid">
            <span>返回主页</span><span class="kbd-group"><kbd>Esc</kbd></span>
            <span>光标处放热/冷源</span><span class="kbd-group"><kbd>1</kbd><kbd>2</kbd></span>
            <span>暂停 / 继续</span><span class="kbd-group"><kbd>Space</kbd><kbd>P</kbd></span>
            <span>重置关卡</span><span class="kbd-group"><kbd>R</kbd></span>
            <span>声音开关</span><span class="kbd-group"><kbd>M</kbd></span>
            <span>减速 / 加速</span><span class="kbd-group"><kbd>[</kbd><kbd>]</kbd></span>
            <span>后退（撤销）</span><span class="kbd-group"><kbd>Ctrl/Cmd+Z</kbd></span>
            <span>前进（重做）</span><span class="kbd-group"><kbd>Ctrl/Cmd+Shift+Z</kbd><kbd>Ctrl+Y</kbd></span>
          </div>
        </details>
        <div class="divider" role="separator"></div>
        ${this.toyAuthor
          ? html`
              <div class="author">
                ${this.toyAuthor.avatar ? html`<img class="a-avatar" src=${this.toyAuthor.avatar} alt="" />` : nothing}
                <span class="a-meta">
                  <b class="a-name">${this.toyAuthor.nickname}</b>
                  ${this.toyAuthor.sign ? html`<span class="a-sign">${this.toyAuthor.sign}</span>` : nothing}
                </span>
                <span class="a-fans">粉丝 ${formatCount(this.toyAuthor.follower)}</span>
              </div>
              <div class="divider" role="separator"></div>
            `
          : nothing}
        ${this.renderPlayer()}
        <p class="line">${description}</p>
        <p class="line">作者：${author.name}</p>
        <p class="line">版本：v${version}</p>
        <div class="links">
          <span class="pill-link">Github @HK-SHAO</span>
          <a href=${PROMO_VIDEO_URL} target="_blank" rel="noopener" @click=${this.onVideoClick}>B站@烧风</a>
        </div>
        <p class="copyright">版权所有 © ${new Date().getFullYear()} HK-SHAO</p>
      </section>
    `
  }

  private renderPlayer() {
    const stats = this.playStats()
    const statsLine = html`<span class="p-stats"
      >通关 ${stats.done}/${LEVELS.length} · 最佳总耗时 ${formatTime(stats.total)}</span
    >`
    return html`
      <div class="player">
        ${this.player
          ? html`
              ${this.player.avatar ? html`<img class="a-avatar" src=${this.player.avatar} alt="" />` : nothing}
              <span class="a-meta">
                <b class="a-name">${this.player.nickname}</b>
                ${statsLine}
              </span>
            `
          : html`
              <span class="a-avatar blank" aria-hidden="true"></span>
              <span class="a-meta">
                ${isToyHost()
                  ? this.playerPending
                    ? html`<b class="a-name dim">获取中…</b>`
                    : this.playerAsked
                      ? html`<b class="a-name dim">未获取到B站身份</b>`
                      : html`<button class="a-name dim reveal" @click=${this.revealPlayer}>显示我的B站身份</button>`
                  : html`<b class="a-name dim">本机玩家</b>`}
                ${statsLine}
              </span>
            `}
      </div>
      <div class="divider" role="separator"></div>
    `
  }

  static styles = [
    boxReset,
    pillLink,
    card,
    css`
      :host {
        display: block;
      }

      .about {
        padding: var(--sp-4) var(--sp-5-25);
      }

      .brand {
        display: block;
        width: 12rem;
        height: auto;
        aspect-ratio: 1 / 1;
        object-fit: contain;
        margin: 0 auto 0;
      }

      .wip {
        margin: 0 0 var(--sp-3);
        font-size: 0.75rem;
        font-weight: 600;
        color: var(--hot);
        text-align: center;
      }

      .intro summary,
      .keys summary {
        list-style: none;
        cursor: pointer;
        margin: 0 0 var(--sp-2);
        font-size: 0.75rem;
        font-weight: 600;
        color: var(--ink-soft);
        text-align: center;
        user-select: none;
        -webkit-user-select: none;
        transition: color 120ms ease-out;
      }

      .intro summary:hover,
      .keys summary:hover {
        color: var(--ink);
      }

      .intro summary .caret,
      .keys summary .caret {
        display: inline-block;
        font-weight: 700;
        transition: transform 160ms ease-out;
      }

      .intro[open] summary .caret,
      .keys[open] summary .caret {
        transform: rotate(90deg);
      }

      .intro summary::-webkit-details-marker,
      .keys summary::-webkit-details-marker {
        display: none;
      }

      .intro p {
        margin: 0 0 0.5rem;
        font-size: 0.75rem;
        line-height: 1.7;
        color: var(--ink-soft);
        text-align: left;
      }

      .intro p:last-child {
        margin-bottom: 0;
      }

      .keys-grid {
        display: grid;
        grid-template-columns: auto auto;
        justify-content: center;
        column-gap: var(--sp-3);
        row-gap: var(--sp-1);
        font-size: 0.75rem;
        color: var(--ink-soft);
      }

      .kbd-group {
        display: flex;
        gap: var(--sp-1);
        justify-content: flex-end;
      }

      kbd {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        padding: var(--sp-0-5) var(--sp-1-5);
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        font-size: 0.6875rem;
        line-height: 1;
        color: var(--ink-soft);
        background: rgba(255, 253, 248, 0.7);
        border: 1px solid rgba(61, 52, 39, 0.12);
        border-bottom-width: 2px;
        border-radius: var(--r-sm);
        corner-shape: squircle;
        white-space: nowrap;
      }

      .divider {
        margin: var(--sp-3) 0;
        border-top: 1px solid rgba(61, 52, 39, 0.08);
      }

      .author {
        display: flex;
        align-items: center;
        gap: var(--sp-3);
        margin: 0 0 0;
      }

      .a-avatar {
        flex: none;
        width: 2.5rem;
        height: 2.5rem;
        border-radius: 50%;
        object-fit: cover;
        background: rgba(61, 52, 39, 0.08);
      }

      .a-meta {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 1px;
        text-align: left;
      }

      .a-name {
        font-size: 0.875rem;
        font-weight: 700;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .a-sign {
        font-size: 0.75rem;
        color: var(--ink-soft);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .a-fans {
        flex: none;
        font-size: 0.75rem;
        font-variant-numeric: tabular-nums;
        color: var(--ink-soft);
      }

      .player {
        display: flex;
        align-items: center;
        gap: var(--sp-3);
      }

      .a-avatar.blank {
        background: rgba(61, 52, 39, 0.12);
      }

      .a-name.dim {
        color: var(--ink-soft);
        font-weight: 600;
      }

      .reveal {
        align-self: flex-start;
        padding: 0;
        border: none;
        background: none;
        font-family: inherit;
        text-align: left;
        text-decoration: underline dotted;
        text-decoration-color: rgba(61, 52, 39, 0.35);
        text-underline-offset: 0.2em;
        cursor: pointer;
        transition: color 120ms ease-out;
      }

      .reveal:hover {
        color: var(--ink);
      }

      .p-stats {
        font-size: 0.75rem;
        font-variant-numeric: tabular-nums;
        color: var(--ink-soft);
      }

      .about .line {
        margin: 0;
        font-size: 0.875rem;
        line-height: 1.8;
        color: var(--ink-soft);
      }

      .links {
        display: flex;
        flex-wrap: wrap;
        justify-content: center;
        gap: var(--sp-2);
        margin-top: var(--sp-3);
      }

      .copyright {
        margin: var(--sp-3) 0 0;
        font-size: 0.75rem;
        color: var(--ink-soft);
        opacity: 0.7;
        text-align: center;
      }
    `,
  ]
}

declare global {
  interface HTMLElementTagNameMap {
    'sf-about-card': SfAboutCard
  }
}
