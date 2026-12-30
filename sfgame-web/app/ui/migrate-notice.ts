import { t } from './messages.ts'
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
      <sf-sheet label=${t.moved} @close=${() => this.remove()}>
        <p class="tip">${t.movedTip}</p>
        <div slot="actions">
          <a class="btn primary" href=${TOY_URL} target="_blank" rel="noopener noreferrer">${t.newSite}</a>
          <button class="btn stay" @click=${() => this.sheet.close()}>${t.stay}</button>
        </div>
      </sf-sheet>
    `
  }

  static styles = [
    base,
    buttons,
    css`
      .tip {
        font-size: var(--t-md);
        line-height: var(--leading);
        text-wrap: pretty;
        color: var(--ink-2);
      }

      .btn {
        width: 100%;
      }

      .stay {
        margin-top: var(--s2);
      }
    `,
  ]
}

declare global {
  interface HTMLElementTagNameMap {
    'sf-migrate': SfMigrate
  }
}
