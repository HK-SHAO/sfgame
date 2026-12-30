import { LitElement, css, html, nothing } from 'lit'
import { customElement, state } from 'lit/decorators.js'
import { author, description, version } from '../../package.json'
import { LEVELS } from '../game/levels.ts'
import { progress } from '../game/progress.ts'
import { formatTime } from '../game/timer.ts'
import { isToyHost, toyCall } from '../toy/sdk.ts'
import { fb } from '../core/feedback.ts'
import { base, buttons } from './shared-styles.ts'
import { iconNext, iconPlay, iconUser } from './icons.ts'
import { logo } from './logo.ts'
import { PROMO_VIDEO_URL, onPromoClick } from './promo.ts'
import './changelog'

function formatCount(n: number): string {
  if (n >= 10000) return `${(n / 10000).toFixed(1)}万`
  return String(n)
}

const KEYS: [string, string[]][] = [
  ['放热源 / 冷源（鼠标处）', ['1', '2']],
  ['暂停 / 继续', ['空格', 'P']],
  ['重新飞', ['R']],
  ['慢一点 / 快一点', ['[', ']']],
  ['声音开关', ['M']],
  ['撤销 / 重做', ['Ctrl/⌘ Z', 'Ctrl/⌘ ⇧ Z']],
  ['回主页', ['Esc']],
]

@customElement('sf-about-card')
export class SfAboutCard extends LitElement {
  @state() private toyAuthor: ToySDK.AuthorProfile | null = null
  @state() private player: ToySDK.UserProfileResp | null = null
  @state() private playerAsked = false
  @state() private playerPending = false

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
      const b = progress.best(l.id)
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
    const { done, total } = this.playStats()
    return html`
      <div class="hero">
        ${logo}
        <p>${description}</p>
      </div>
      ${this.renderPlayer(done, total)}
      <details open>
        <summary>游戏介绍${iconNext}</summary>
        <p>烧风，一款关于风与温度的治愈解谜游戏。你用温度创造风，护送纸飞机抵达远方。</p>
        <p>
          在底部选热源或冷源，点一下就放，再点一下拿走；长按放另一种。空气遇热上升、遇冷下沉，冷暖之间的压力差就是风。
        </p>
        <p>
          风托起纸飞机，穿过山谷、绕过山峰，抵达旗帜即通关；赶在标准时间内、集齐沿途光羽，各得一颗星。没有敌人，没有倒计时，只有风和你想去的方向。
        </p>
        <p>
          每一关都是一场物理小实验：燃烧的篝火、顺坡滑落的冷气、摇头的风扇、起伏的潮汐，还有初霜与灼原的极端气候，等待你读懂。
        </p>
        <p>
          风的背后是真实流体模拟与严谨数学——从牛顿硬球物理可以推导出玻尔兹曼和 NS 方程。风不是魔法，而是温度的翻译。
        </p>
        <p>六篇三十关：从第一缕风，到越过天堑、彩云满天，直至星海。配上安静的钢琴与箫声，愿你玩得开心。</p>
      </details>
      <details>
        <summary>About the game${iconNext}</summary>
        <p lang="en">
          Shaofeng is a cozy puzzle game about wind and temperature. You carry a paper airplane home on wind you create.
        </p>
        <p lang="en">
          Pick hot or cold at the bottom and tap to place it; tap it again to remove it, or long-press to place the
          other kind. Warm air rises, cool air sinks, and the pressure between them becomes wind.
        </p>
        <p lang="en">
          Your wind lifts the little paper plane over valleys and ridges to the flag. Beat the par time and gather every
          light feather for extra stars. No enemies, no countdown — just wind, and wherever you want to go.
        </p>
        <p lang="en">
          Each level is a small physics experiment: crackling fires, cold air spilling downhill, swaying fans, breathing
          tides, and the extremes of frost and scorching heat — all waiting for you to read them.
        </p>
        <p lang="en">
          Behind the wind is a real fluid simulation and rigorous math — from Newtonian hard-sphere physics, the
          Boltzmann and Navier–Stokes equations follow. Wind is not magic; it is temperature, translated.
        </p>
        <p lang="en">
          Six chapters, thirty flights: from the first breeze to the great divide, a sky full of color, and the sea of
          stars — accompanied by gentle piano and the xiao flute. Enjoy the flight.
        </p>
      </details>
      <details>
        <summary>键盘快捷键${iconNext}</summary>
        <dl>
          ${KEYS.map(
            ([name, keys]) =>
              html`<dt>${name}</dt>
                <dd>${keys.map((k) => html`<kbd>${k}</kbd>`)}</dd>`,
          )}
        </dl>
      </details>
      <sf-changelog></sf-changelog>
      ${
        this.toyAuthor
          ? html`<div class="who">
              ${this.toyAuthor.avatar ? html`<img src=${this.toyAuthor.avatar} alt="" />` : html`<i>${iconUser}</i>`}
              <p>
                <b>${this.toyAuthor.nickname}</b
                >${this.toyAuthor.sign ? html`<small>${this.toyAuthor.sign}</small>` : nothing}
              </p>
              <small>粉丝 ${formatCount(this.toyAuthor.follower)}</small>
            </div>`
          : nothing
      }
      <a class="btn" href=${PROMO_VIDEO_URL} target="_blank" rel="noopener" @click=${onPromoClick}
        >${iconPlay}B站视频介绍</a
      >
      <footer>
        <p>作者 ${author.name} · Github @HK-SHAO · 版本 v${version}</p>
        <p>灵感来自菲尔兹奖得主邓煜的成果：从牛顿硬球可以推导出玻尔兹曼与 NS 方程，这里的风正由它们驱动。</p>
        <p>液态玻璃 bilalgursen/liquid-glass、unzoid/liquid-glass（MIT）；标题字体 思源宋体（OFL）</p>
        <p>版权所有 © ${new Date().getFullYear()} HK-SHAO</p>
      </footer>
    `
  }

  private renderPlayer(done: number, total: number) {
    const name = this.player
      ? html`<b>${this.player.nickname}</b>`
      : !isToyHost()
        ? html`<b>我的进度</b>`
        : this.playerPending
          ? html`<b>获取中…</b>`
          : this.playerAsked
            ? html`<b>没有获取到 B站身份</b>`
            : html`<button class="reveal" @click=${this.revealPlayer}>显示我的 B站身份</button>`
    return html`
      <div class="who">
        ${this.player?.avatar ? html`<img src=${this.player.avatar} alt="" />` : html`<i>${iconUser}</i>`}
        <p>${name}<small>通过 ${done} / ${LEVELS.length} 关 · 最好成绩合计 ${formatTime(total)}</small></p>
      </div>
    `
  }

  static styles = [
    base,
    buttons,
    css`
      :host {
        display: block;
      }

      .hero {
        display: grid;
        justify-items: center;
        gap: var(--s2);
        padding: var(--s2) 0 var(--s5);
        text-align: center;
      }

      .logo {
        height: 6.5rem;
        fill: var(--ink);
      }

      .logo .rim {
        display: none;
      }

      .logo .face .fire {
        fill: var(--hot-bright);
      }

      details {
        margin-bottom: var(--s2);
        padding: 0 var(--s4);
        border-radius: 1.375rem;
        background: var(--fill);
        interpolate-size: allow-keywords;
      }

      details::details-content {
        height: 0;
        overflow: hidden;
        transition:
          height 460ms var(--glide),
          content-visibility 460ms allow-discrete;
      }

      details[open]::details-content {
        height: auto;
      }

      summary {
        display: flex;
        align-items: center;
        justify-content: space-between;
        min-height: 3.25rem;
        font-weight: 600;
        cursor: pointer;
        list-style: none;
      }

      summary::-webkit-details-marker {
        display: none;
      }

      summary .icon {
        width: 1.125rem;
        height: 1.125rem;
        transition: transform 420ms var(--glide);
      }

      details[open] summary .icon {
        transform: rotate(90deg);
      }

      details p {
        padding-bottom: var(--s3);
        line-height: 1.75;
        color: var(--ink-2);
      }

      dl {
        display: grid;
        grid-template-columns: 1fr auto;
        gap: var(--s2) var(--s4);
        margin: 0;
        padding-bottom: var(--s4);
        align-items: center;
      }

      dd {
        display: flex;
        gap: var(--s1);
        margin: 0;
      }

      kbd {
        min-width: 1.875rem;
        padding: 0.125rem 0.5rem;
        border-radius: 0.5rem;
        background: var(--fill-2);
        font: 600 var(--t-sm) / 1.6 inherit;
        text-align: center;
      }

      .who {
        display: flex;
        align-items: center;
        gap: var(--s3);
        margin-bottom: var(--s2);
        padding: var(--s3) var(--s4);
        border-radius: 1.375rem;
        background: var(--fill);
      }

      .who > :is(img, i) {
        flex: none;
        display: grid;
        width: 2.75rem;
        height: 2.75rem;
        border-radius: 50%;
        background: var(--accent);
        color: #fff;
      }

      .who i .icon {
        margin: auto;
      }

      .who p {
        flex: 1;
        display: grid;
        gap: 0.125rem;
      }

      .who small {
        font-size: var(--t-sm);
        color: var(--ink-2);
      }

      .reveal {
        justify-self: start;
        font-weight: 600;
        text-decoration: underline;
        text-underline-offset: 0.25em;
      }

      .btn {
        width: 100%;
        margin-top: var(--s2);
      }

      footer {
        display: grid;
        gap: var(--s2);
        margin-top: var(--s5);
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
    'sf-about-card': SfAboutCard
  }
}
