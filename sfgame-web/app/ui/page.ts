import { t } from './messages.ts'
import { LitElement, css, html } from 'lit'
import { customElement, property } from 'lit/decorators.js'
import { glass } from './glass.ts'
import { iconBack } from './icons.ts'
import { base, panel } from './shared-styles.ts'

@customElement('sf-page')
export class SfPage extends LitElement {
  @property({ type: Boolean, reflect: true }) wide = false
  @property() label = ''

  protected override render() {
    return html`
      <main class="panel" ${glass('panel')}>
        <header>
          <button @click=${() => this.dispatchEvent(new CustomEvent('back'))}>${iconBack}<span>${t.back}</span></button>
          <h1>${this.label}</h1>
        </header>
        <div class="scroll"><slot></slot></div>
      </main>
    `
  }

  static styles = [
    base,
    panel,
    css`
      :host {
        display: flex;
        height: 100%;
        padding: var(--frame);
        opacity: var(--ui);
      }

      main {
        --panel-pad: var(--s4);
        width: min(36rem, 100%);
        margin: auto;
      }

      @media (min-width: 860px) {
        :host([wide]) main {
          width: min(56rem, 100%);
          --panel-pad: var(--s5);
        }
      }

      button {
        display: flex;
        align-items: center;
        gap: var(--s1);
        padding: 0 var(--s4) 0 var(--s2);
        font-weight: 600;
      }
    `,
  ]
}

declare global {
  interface HTMLElementTagNameMap {
    'sf-page': SfPage
  }
}
