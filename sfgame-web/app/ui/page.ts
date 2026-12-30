import { LitElement, css, html } from 'lit'
import { customElement, property } from 'lit/decorators.js'
import { glass } from './glass.ts'
import { iconBack } from './icons.ts'
import { base } from './shared-styles.ts'

@customElement('sf-page')
export class SfPage extends LitElement {
  @property() label = ''
  @property({ type: Boolean, reflect: true }) tall = false

  protected override render() {
    return html`
      <main ${glass('panel')}>
        <header>
          <button @click=${() => this.dispatchEvent(new CustomEvent('back'))}>${iconBack}<span>返回</span></button>
          <h1>${this.label}</h1>
        </header>
        <div class="scroll"><slot></slot></div>
      </main>
    `
  }

  static styles = [
    base,
    css`
      :host {
        display: flex;
        height: 100%;
        padding: calc(var(--s4) + var(--safe-t)) calc(var(--s4) + var(--safe-r)) calc(var(--s4) + var(--safe-b))
          calc(var(--s4) + var(--safe-l));
        opacity: var(--ui);
      }

      main {
        display: flex;
        flex-direction: column;
        width: min(36rem, 100%);
        max-height: 100%;
        margin: 0 auto auto;
        border-radius: 2rem;
        overflow: hidden;
      }

      :host([tall]) main {
        height: 100%;
      }

      header {
        display: flex;
        align-items: center;
        gap: var(--s4);
        padding: var(--s4) var(--s5) var(--s3) var(--s4);
      }

      h1 {
        font: 700 var(--t-xl) / 1.2 var(--font-title);
      }

      button {
        display: flex;
        align-items: center;
        gap: var(--s1);
        min-height: var(--tap);
        padding: 0 1.125rem 0 0.625rem;
        border-radius: var(--r-pill);
        background: var(--fill);
        font-weight: 600;
      }

      .scroll {
        flex: 1;
        min-height: 0;
        overflow-y: auto;
        overscroll-behavior: contain;
        padding: var(--s2) var(--s4) var(--s5);
        scrollbar-width: thin;
        scrollbar-color: var(--line) transparent;
        mask-image: linear-gradient(transparent, #000 0.75rem, #000 calc(100% - 1.5rem), transparent);
      }
    `,
  ]
}

declare global {
  interface HTMLElementTagNameMap {
    'sf-page': SfPage
  }
}
