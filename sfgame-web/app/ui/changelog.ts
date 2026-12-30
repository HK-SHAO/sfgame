import { locale } from '../core/locale.ts'
import { t } from './messages.ts'
import { LitElement, css, html, nothing } from 'lit'
import { customElement, state } from 'lit/decorators.js'
import { base } from './shared-styles.ts'
import entries from './changelog.json'

const RECENT = 2

@customElement('sf-changelog')
export class SfChangelog extends LitElement {
  @state() private all = false

  protected override render() {
    return html`
      <ol>
        ${(this.all ? entries : entries.slice(0, RECENT)).map(
          (e) => html`
            <li>
              <h3>${e.version}<time>${e.date.replaceAll('-', '.')}</time></h3>
              <ul>
                ${(locale === 'en' ? e.en : e.items).map((text) => html`<li>${text}</li>`)}
              </ul>
            </li>
          `,
        )}
      </ol>
      ${this.all ? nothing : html`<button @click=${() => (this.all = true)}>${t.older}</button>`}
    `
  }

  static styles = [
    base,
    css`
      :host {
        display: block;
      }

      ol {
        display: grid;
        gap: var(--s4);
        margin: 0;
        padding: 0;
        list-style: none;
      }

      h3 {
        display: flex;
        align-items: baseline;
        gap: var(--s2);
        margin-bottom: var(--s1);
        font-size: var(--t-md);
        font-variant-numeric: tabular-nums;
      }

      time {
        font-size: var(--t-sm);
        font-weight: 500;
        color: var(--ink-2);
      }

      ul {
        display: grid;
        gap: 0.125rem;
        padding-left: 1.125rem;
        list-style: disc;
      }

      ul li {
        font-size: var(--t-sm);
        line-height: 1.65;
        color: var(--ink-2);
        text-wrap: pretty;
      }

      button {
        min-height: var(--tap);
        margin: var(--s2) 0 calc(-1 * var(--s3));
        font-weight: 600;
        color: var(--accent-text);
      }
    `,
  ]
}

declare global {
  interface HTMLElementTagNameMap {
    'sf-changelog': SfChangelog
  }
}
