import { t } from '../ui/messages.ts'
import { LitElement, css, html } from 'lit'
import { customElement, property } from 'lit/decorators.js'
import { iconDatabase, iconGear, iconInfo, iconNext } from '../ui/icons.ts'
import { base, rows } from '../ui/shared-styles.ts'
import '../ui/page.ts'

@customElement('sf-dev-menu')
export class SfDevMenu extends LitElement {
  @property({ attribute: false }) dev = false

  private send(type: string, detail?: unknown) {
    this.dispatchEvent(new CustomEvent(type, { detail }))
  }

  protected override render() {
    return html`
      <sf-page label=${t.developer} @back=${() => this.send('back')}>
        <div class="rows">
          <button class="row" role="switch" aria-checked=${this.dev} @click=${() => this.send('toggle-dev', !this.dev)}>
            ${iconGear}
            <span class="text">${t.devMode}<small>${t.devHint}</small></span>
            <i></i>
          </button>
          <button class="row" @click=${() => this.send('open-storage')}>
            ${iconDatabase}<span class="text">${t.storage}<small>${t.manage}</small></span>
            <span class="go">${iconNext}</span>
          </button>
          <button class="row" @click=${() => this.send('open-about')}>
            ${iconInfo}<span class="text">${t.aboutGame}</span><span class="go">${iconNext}</span>
          </button>
        </div>
      </sf-page>
    `
  }

  static styles = [
    base,
    rows,
    css`
      :host {
        display: block;
        height: 100%;
      }

      i {
        flex: none;
        width: 3rem;
        height: 1.75rem;
        padding: 0.1875rem;
        border-radius: var(--r-pill);
        background: color-mix(in srgb, var(--ink) 35%, transparent);
        transition: background-color 320ms var(--ease);
      }

      i::before {
        content: '';
        display: block;
        height: 100%;
        aspect-ratio: 1;
        border-radius: 50%;
        background: #fff;
        transition: transform 420ms var(--glide);
      }

      [aria-checked='true'] i {
        background: var(--accent);
      }

      [aria-checked='true'] i::before {
        transform: translateX(1.25rem);
      }
    `,
  ]
}

declare global {
  interface HTMLElementTagNameMap {
    'sf-dev-menu': SfDevMenu
  }
}
