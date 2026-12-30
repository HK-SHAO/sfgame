import { LitElement, css, html, nothing, type TemplateResult } from 'lit'
import { customElement, state } from 'lit/decorators.js'
import { author, version } from '../../package.json'
import { LEVELS } from '../game/levels.ts'
import { countStars } from '../game/stars.ts'
import { progress } from '../game/progress.ts'
import { formatTime } from '../game/timer.ts'
import { AUTHOR_SPACE_URL, AUTHOR_UID } from '../toy/engage.ts'
import { isToyHost, toyCall, toyNavigateSpace } from '../toy/sdk.ts'
import { fb } from '../core/feedback.ts'
import { base, rows } from './shared-styles.ts'
import { iconFeather, iconGlobe, iconHeart, iconKeyboard, iconHistory, iconNext, iconPlay, iconUser } from './icons.ts'
import { logo } from './logo.ts'
import { PROMO_VIDEO_URL, onPromoClick } from './promo.ts'
import './changelog.ts'

const CREDITS = [
  ['液态玻璃', 'bilalgursen/liquid-glass', 'MIT'],
  ['磨砂玻璃', 'unzoid/liquid-glass', 'MIT'],
  ['标题字体', '思源宋体', 'OFL'],
]

const KEYS: [string, string[]][] = [
  ['放热源 / 冷源（鼠标处）', ['1', '2']],
  ['暂停 / 继续', ['空格', 'P']],
  ['重新飞', ['R']],
  ['慢一点 / 快一点', ['[', ']']],
  ['声音开关', ['M']],
  ['撤销 / 重做', ['Ctrl/⌘ Z', 'Ctrl/⌘ ⇧ Z']],
  ['回主页', ['Esc']],
]

const go = html`<span class="go">${iconNext}</span>`

@customElement('sf-about-card')
export class SfAboutCard extends LitElement {
  @state() private toyAuthor: ToySDK.AuthorProfile | null = null
  @state() private player: ToySDK.UserProfileResp | null = null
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
    void toyCall((t) => t.getAuthorProfile()).then((r) => {
      if (r && r.status === 'ok' && r.data) this.toyAuthor = r.data
    })
  }

  protected override render() {
    return html`
      <div class="hero">
        ${logo}
        <p>用温度创造风，把纸飞机送到远方</p>
      </div>
      ${this.renderJourney()}
      <p class="lead">
        空气遇热上升、遇冷下沉，冷暖之间就有了风。这里的风由真实的流体模拟算出来，草、旗帜、云和热浪都随它而动。没有敌人，没有倒计时，飞丢了就再飞一次。
      </p>
      <div class="rows">
        <a class="row" href=${PROMO_VIDEO_URL} target="_blank" rel="noopener" @click=${onPromoClick}>
          ${iconPlay}<span class="text">看视频介绍</span>${go}
        </a>
        ${this.renderKeys()} ${this.renderMore(iconHistory, '更新历史', html`<sf-changelog></sf-changelog>`)}
        ${this.renderMore(
          iconGlobe,
          'English',
          html`<p lang="en">
            Shape the wind with heat and cold, and carry a paper plane to the flag. Warm air rises, cool air sinks, and
            the difference between them becomes wind — a real fluid simulation that also moves the grass, flags and
            clouds. No enemies, no countdown: if a flight fails, fly again.
          </p>`,
        )}
      </div>
      <div class="rows">
        ${this.renderAuthor()}
        ${this.renderMore(
          iconFeather,
          '灵感来源',
          html`<p>
            菲尔兹奖得主邓煜的成果：从牛顿力学里的硬球碰撞，可以推导出玻尔兹曼方程与纳维–斯托克斯方程。这里的风，正由它们驱动。
          </p>`,
        )}
        ${this.renderMore(
          iconHeart,
          '开源致谢',
          html`<dl>
            ${CREDITS.map(
              ([what, name, license]) =>
                html`<dt>${what}</dt>
                  <dd><span>${name}</span><small>${license}</small></dd>`,
            )}
          </dl>`,
        )}
      </div>
      <p class="fine">版本 ${version.split('-')[0]}<i></i>© ${new Date().getFullYear()} ${author.name}</p>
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
      '键盘快捷键',
      html`<dl class="keys">
        ${KEYS.map(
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
        <span class="text">${a?.nickname ?? author.name}</span><small>作者</small>${go}
      </a>
    `
  }

  private renderJourney() {
    const best = LEVELS.map((l) => progress.best(l.id)).filter((b) => b !== undefined)
    const stars = best.reduce((n, b) => n + countStars(b.stars), 0)
    const total = best.reduce((n, b) => n + b.total, 0)
    return html`
      <section class="rows" style="--rule: 0px" aria-label="我的旅程">
        ${isToyHost() ? this.renderPlayer() : nothing}
        <ul>
          <li>
            <b>${best.length}<small>/${LEVELS.length}</small></b
            >通过关卡
          </li>
          <li>
            <b>${stars}<small>/${LEVELS.length * 3}</small></b
            >得到星星
          </li>
          <li><b>${best.length > 0 ? formatTime(total) : '—'}</b>最好成绩合计</li>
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
    const label = this.playerPending
      ? '正在获取…'
      : this.playerMissed
        ? '没有获取到，点一下再试'
        : '显示我的 B站头像和昵称'
    return html`<button class="row" ?disabled=${this.playerPending} @click=${this.revealPlayer}>
      ${iconUser}<span class="text">${label}</span>${go}
    </button>`
  }

  static styles = [
    base,
    rows,
    css`
      :host {
        display: grid;
        gap: var(--s4);
      }

      .hero {
        display: grid;
        justify-items: center;
        gap: var(--s2);
        padding-bottom: var(--s2);
        font-size: var(--t-md);
        font-weight: 600;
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

      section ul {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        padding: var(--s4) 0;
      }

      section li {
        display: grid;
        justify-items: center;
        gap: 0.125rem;
        font-size: var(--t-sm);
        color: var(--ink-2);
      }

      section li + li {
        border-left: 1px solid var(--line);
      }

      section b {
        font-size: 1.5rem;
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
        line-height: 1.8;
        color: var(--ink-2);
        text-wrap: pretty;
      }

      .row img {
        border-radius: 50%;
      }

      dl {
        display: grid;
        grid-template-columns: auto 1fr;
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
        font: 600 var(--t-sm) / 1.6 inherit;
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
