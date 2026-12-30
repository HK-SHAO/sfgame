import { LitElement, css, html } from 'lit'
import { customElement, query } from 'lit/decorators.js'
import { TOY_URL } from './promo.ts'
import { base, buttons } from './shared-styles.ts'
import type { SfSheet } from './sheet.ts'
import './sheet.ts'

@customElement('sf-migrate')
export class SfMigrate extends LitElement {
  @query('sf-sheet') private sheet!: SfSheet

  protected override render() {
    return html`
      <sf-sheet label="烧风搬家啦" @close=${() => this.remove()}>
        <p class="tip">它现在住在 B站的「小玩具」里，有排行榜，换设备也能接着玩。这里的网页版不再更新。</p>
        <a class="btn primary" href=${TOY_URL} target="_blank" rel="noopener noreferrer">去新家玩</a>
        <button class="btn stay" @click=${() => this.sheet.close()}>先在这里玩</button>
      </sf-sheet>
    `
  }

  static styles = [
    base,
    buttons,
    css`
      .tip {
        font-size: var(--t-md);
        line-height: 1.7;
        text-wrap: pretty;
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
