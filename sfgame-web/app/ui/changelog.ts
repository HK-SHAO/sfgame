import { LitElement, css, html, nothing } from 'lit'
import { customElement } from 'lit/decorators.js'
import { iconNext } from './icons.ts'
import { base } from './shared-styles.ts'
import entries from './changelog.json'

interface ChangelogItem {
  text: string
  hash?: string
}

interface ChangelogEntry {
  version: string
  date: string
  items: ChangelogItem[]
}

function formatDate(iso: string): string {
  const d = iso.split('-')
  return `${d[1]}.${d[2]}`
}

@customElement('sf-changelog')
export class SfChangelog extends LitElement {
  private entries = entries as ChangelogEntry[]

  protected override render() {
    return html`
      <details>
        <summary>更新历史${iconNext}</summary>
        ${this.entries.map(
          (e) => html`
            <section>
              <h3>v${e.version}<small>${formatDate(e.date)}</small></h3>
              <ul>
                ${e.items.map((item) => html`<li>${item.text}${item.hash ? html`<code>${item.hash}</code>` : nothing}</li>`)}
              </ul>
            </section>
          `,
        )}
      </details>
    `
  }

  static styles = [
    base,
    css`
      :host {
        display: block;
      }

      details {
        margin-bottom: var(--s2);
        padding: 0 var(--s4);
        border-radius: 1.375rem;
        background: var(--fill);
        interpolate-size: allow-keywords;
      }

      details::details-content {
        height: 0;
        overflow: hidden;
        transition:
          height 460ms var(--glide),
          content-visibility 460ms allow-discrete;
      }

      details[open]::details-content {
        height: auto;
      }

      summary {
        display: flex;
        align-items: center;
        justify-content: space-between;
        min-height: 3.25rem;
        font-weight: 600;
        cursor: pointer;
        list-style: none;
      }

      summary::-webkit-details-marker {
        display: none;
      }

      summary .icon {
        width: 1.125rem;
        height: 1.125rem;
        transition: transform 420ms var(--glide);
      }

      details[open] summary .icon {
        transform: rotate(90deg);
      }

      section {
        padding-bottom: var(--s4);
      }

      h3 {
        font-size: var(--t-md);
      }

      small {
        margin-left: var(--s2);
        font-weight: 500;
        color: var(--ink-2);
      }

      li {
        padding-left: 1em;
        text-indent: -1em;
        font-size: var(--t-sm);
        line-height: 1.7;
        color: var(--ink-2);
      }

      li::before {
        content: '· ';
        font-weight: 700;
      }

      code {
        margin-left: var(--s1);
        font: var(--t-xs) var(--font-mono);
        opacity: 0.75;
      }
    `,
  ]
}

declare global {
  interface HTMLElementTagNameMap {
    'sf-changelog': SfChangelog
  }
}
