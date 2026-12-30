import { SOURCE_PENALTY, GROUND_PENALTY_RATE } from '../game/timer.ts'
import { t } from './messages.ts'
import { LitElement, css, html, nothing } from 'lit'
import { customElement, property, query } from 'lit/decorators.js'
import { base, buttons, rows } from './shared-styles.ts'
import { iconFlame, iconSnow, iconStar, iconTrash } from './icons.ts'
import type { SfSheet } from './sheet.ts'
import './sheet.ts'

@customElement('sf-help-sheet')
export class SfHelpSheet extends LitElement {
  @property({ type: Boolean }) hot = true
  @property({ type: Boolean }) cold = true
  @query('sf-sheet') private sheet!: SfSheet

  protected override render() {
    return html`
      <sf-sheet wide label=${t.howTo} @close=${() => this.dispatchEvent(new Event('close'))}>
        <p class="goal">${t.goal}</p>
        <ul class="rows">
          ${
            this.hot
              ? html`<li class="hot">
                  <i>${iconFlame}</i>
                  <p><b>${t.heatRises}</b>${this.cold ? t.placeHot : t.hotOnly}</p>
                </li>`
              : nothing
          }
          ${
            this.cold
              ? html`<li class="cold">
                  <i>${iconSnow}</i>
                  <p><b>${t.coldSinks}</b>${this.hot ? t.placeCold : t.coldOnly}</p>
                </li>`
              : nothing
          }
          <li>
            <i>${iconTrash}</i>
            <p><b>${t.mistake}</b>${t.remove}</p>
          </li>
          <li class="gold">
            <i>${iconStar}</i>
            <p><b>${t.threeStars}</b>${t.objectives}</p>
          </li>
        </ul>
        <p class="rule">${t.timeRule(SOURCE_PENALTY, GROUND_PENALTY_RATE)}</p>
        <div slot="actions"><button class="btn primary" @click=${() => this.sheet.close()}>${t.gotIt}</button></div>
      </sf-sheet>
    `
  }

  static styles = [
    base,
    buttons,
    rows,
    css`
      .btn {
        width: 100%;
      }

      .goal {
        font-size: var(--t-md);
        line-height: 1.45;
        font-weight: 600;
      }

      .rule {
        margin-top: var(--s3);
        color: var(--ink-2);
        font-size: var(--t-sm);
        line-height: 1.5;
      }

      .rows {
        --rule: 4.375rem;
        margin-top: var(--s4);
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
        width: var(--tap);
        height: var(--tap);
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

      @media (max-height: 460px) and (min-width: 500px) {
        li {
          padding-block: var(--s1);
          line-height: 1.4;
        }

        .rule {
          margin-top: var(--s1);
        }

        i {
          width: 2.25rem;
          height: 2.25rem;
        }

        .rows {
          --rule: 3.75rem;
          display: grid;
          grid-template-columns: 1fr 1fr;
          margin-top: var(--s2);
        }

        li:last-child:nth-child(odd) {
          grid-column: 1 / -1;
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
