import { LitElement, css, html, nothing } from 'lit'
import { customElement, property, query } from 'lit/decorators.js'
import { base, buttons, rows } from './shared-styles.ts'
import { iconFlame, iconSnow, iconStar, iconTrash } from './icons.ts'
import type { SfSheet } from './sheet.ts'
import './sheet.ts'

@customElement('sf-help-sheet')
export class SfHelpSheet extends LitElement {
  @property({ type: Boolean }) cold = true
  @query('sf-sheet') private sheet!: SfSheet

  protected override render() {
    return html`
      <sf-sheet wide label="怎么玩" @close=${() => this.dispatchEvent(new Event('close'))}>
        <p class="goal">用风把纸飞机送到旗帜旁边。</p>
        <ul class="rows">
          <li class="hot">
            <i>${iconFlame}</i>
            <p><b>热源让风往上吹</b>选「热源」，点一下空地</p>
          </li>
          ${
            this.cold
              ? html`<li class="cold">
                  <i>${iconSnow}</i>
                  <p><b>冷源让风往下沉</b>选「冷源」再点，长按空地也行</p>
                </li>`
              : nothing
          }
          <li>
            <i>${iconTrash}</i>
            <p><b>放错了？</b>再点它一下就拿走</p>
          </li>
          <li class="gold">
            <i>${iconStar}</i>
            <p><b>每关三颗星</b>到达旗帜、飞得够快、集齐光羽</p>
          </li>
        </ul>
        <button class="btn primary" @click=${() => this.sheet.close()}>知道了</button>
      </sf-sheet>
    `
  }

  static styles = [
    base,
    buttons,
    rows,
    css`
      .goal {
        font-size: 1.125rem;
        font-weight: 600;
      }

      .rows {
        --rule: 4.375rem;
        margin: var(--s4) 0 var(--s5);
      }

      li {
        display: flex;
        align-items: center;
        gap: var(--s3);
        padding: var(--s3);
        line-height: 1.5;
        font-size: var(--t-sm);
        color: var(--ink-2);
      }

      i {
        flex: none;
        display: grid;
        width: 2.875rem;
        height: 2.875rem;
        border-radius: 50%;
        background: #53677a;
        color: #fff;
      }

      i .icon {
        margin: auto;
      }

      .hot i {
        background: var(--hot);
      }

      .cold i {
        background: var(--cold);
      }

      .gold i {
        background: #b26a00;
      }

      b {
        display: block;
        font-size: var(--t-md);
        color: var(--ink);
      }

      .btn {
        width: 100%;
      }

      @media (max-height: 460px) {
        .rows {
          display: grid;
          grid-template-columns: 1fr 1fr;
          margin: var(--s3) 0;
        }

        li:nth-child(2)::before {
          display: none;
        }
      }
    `,
  ]
}

declare global {
  interface HTMLElementTagNameMap {
    'sf-help-sheet': SfHelpSheet
  }
}
