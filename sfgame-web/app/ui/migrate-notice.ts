import { LitElement, css, html } from 'lit'
import { customElement, query } from 'lit/decorators.js'
import { base, buttons } from './shared-styles.ts'
import type { SfSheet } from './sheet.ts'
import './sheet'

const TOY_URL = 'https://www.bilibili.com/toy/sf/index.html'

@customElement('sf-migrate')
export class SfMigrate extends LitElement {
  @query('sf-sheet') private sheet!: SfSheet

  protected override render() {
    return html`
      <sf-sheet label="烧风搬家啦" @close=${() => this.remove()}>
        <p class="tip">新版本已登陆哔哩哔哩「小玩具」平台：排行榜、云存档、互动解锁等功能上线，此版本将停止更新。</p>
        <a class="btn primary" href=${TOY_URL} target="_blank" rel="noopener noreferrer">前往新版本</a>
        <button class="btn stay" @click=${() => this.sheet.close()}>暂不前往，继续当前版本</button>
      </sf-sheet>
    `
  }

  static styles = [
    base,
    buttons,
    css`
      .tip {
        line-height: 1.6;
        color: var(--ink-2);
      }

      .btn {
        width: 100%;
        margin-top: var(--s2);
      }

      .btn.primary {
        margin-top: var(--s5);
      }
    `,
  ]
}

declare global {
  interface HTMLElementTagNameMap {
    'sf-migrate': SfMigrate
  }
}
