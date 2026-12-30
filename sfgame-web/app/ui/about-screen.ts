import { t } from './messages.ts'
import { LitElement, html } from 'lit'
import { customElement } from 'lit/decorators.js'
import './page.ts'
import './about-card.ts'

@customElement('sf-about')
export class SfAboutScreen extends LitElement {
  protected override render() {
    return html`<sf-page wide label=${t.about} @back=${() => this.dispatchEvent(new CustomEvent('back'))}
      ><sf-about-card></sf-about-card
    ></sf-page>`
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sf-about': SfAboutScreen
  }
}
