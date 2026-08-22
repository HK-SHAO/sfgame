import { LitElement, css, html, nothing } from 'lit'
import { customElement, state } from 'lit/decorators.js'
import entries from './changelog.json'

interface ChangelogItem {
  text: string
  hash: string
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
  @state() private entries: ChangelogEntry[] | null = null

  override connectedCallback() {
    super.connectedCallback()
    this.entries = entries as ChangelogEntry[]
  }

  protected override render() {
    if (!this.entries) return nothing
    return html`
      <details class="changelog">
        <summary>更新历史 <span class="caret" aria-hidden="true">›</span></summary>
        ${this.entries.map(
          (e) => html`
            <div class="ver">
              <b class="ver-tag">v${e.version}</b>
              <span class="ver-date">${formatDate(e.date)}</span>
              <ul>
                ${e.items.map(
                  (item) => html`<li>${item.text} <span class="hash">${item.hash}</span></li>`,
                )}
              </ul>
            </div>
          `,
        )}
      </details>
    `
  }

  static styles = css`
    :host {
      display: block;
      box-sizing: border-box;
    }

    .changelog {
      margin: 0;
    }

    .changelog summary {
      list-style: none;
      cursor: pointer;
      margin: 0 0 var(--sp-2);
      font-size: 0.75rem;
      font-weight: 600;
      color: var(--ink-soft);
      text-align: center;
      user-select: none;
      -webkit-user-select: none;
      transition: color 120ms ease-out;
    }

    .changelog summary:hover {
      color: var(--ink);
    }

    .changelog summary .caret {
      display: inline-block;
      font-weight: 700;
      transition: transform 160ms ease-out;
    }

    .changelog[open] summary .caret {
      transform: rotate(90deg);
    }

    .changelog summary::-webkit-details-marker {
      display: none;
    }

    .ver {
      margin: 0 0 0.625rem;
    }

    .ver:last-child {
      margin-bottom: 0;
    }

    .ver-tag {
      font-size: 0.75rem;
      font-weight: 700;
      color: var(--ink);
      margin-right: var(--sp-1);
    }

    .ver-date {
      font-size: 0.6875rem;
      color: var(--ink-soft);
      font-variant-numeric: tabular-nums;
    }

    ul {
      margin: 0.25rem 0 0;
      padding: 0 0 0 1.25em;
      font-size: 0.75rem;
      line-height: 1.7;
      color: var(--ink-soft);
      text-align: left;
      list-style: disc;
    }

    li {
      margin: 0;
    }

    .hash {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 0.625rem;
      color: var(--ink-soft);
      opacity: 0.5;
      margin-left: 0.25em;
    }
  `
}

declare global {
  interface HTMLElementTagNameMap {
    'sf-changelog': SfChangelog
  }
}
