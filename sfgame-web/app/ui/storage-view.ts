import { LitElement, css, html } from 'lit'
import { customElement, state } from 'lit/decorators.js'
import { name } from '../../package.json'
import { isToyHost } from '../toy/sdk.ts'
import { iconDatabase, iconTrash } from './icons.ts'
import { base, buttons } from './shared-styles.ts'
import './page'

const KEY_PREFIX = `${name}.`

interface StorageEntry {
  key: string
  bytes: number
  raw: string
}

function listEntries(): StorageEntry[] {
  const out: StorageEntry[] = []
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)
    if (!key || !key.startsWith(KEY_PREFIX)) continue
    const raw = localStorage.getItem(key) ?? ''
    out.push({ key, bytes: new TextEncoder().encode(raw).length, raw })
  }
  return out
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`
  return `${(n / 1024).toFixed(1)} KB`
}

@customElement('sf-storage')
export class SfStorage extends LitElement {
  @state() private armed: string | null = null
  private entries: StorageEntry[] = []
  private disarmTimer: ReturnType<typeof setTimeout> | null = null

  connectedCallback() {
    super.connectedCallback()
    this.entries = listEntries()
  }

  private arm(key: string) {
    if (this.armed === key) {
      if (key === '*') {
        for (const e of this.entries) localStorage.removeItem(e.key)
      } else {
        localStorage.removeItem(key)
      }
      location.reload()
      return
    }
    this.armed = key
    if (this.disarmTimer) clearTimeout(this.disarmTimer)
    this.disarmTimer = setTimeout(() => {
      this.armed = null
    }, 3000)
  }

  override disconnectedCallback() {
    if (this.disarmTimer) clearTimeout(this.disarmTimer)
    super.disconnectedCallback()
  }

  protected override render() {
    const total = this.entries.reduce((s, e) => s + e.bytes, 0)
    const all = this.armed === '*'
    return html`
      <sf-page label="存储管理" @back=${() => this.dispatchEvent(new CustomEvent('back'))}>
        ${
          this.entries.length === 0
            ? html`<p class="empty">${iconDatabase}<span>本机还没有保存任何数据</span></p>`
            : this.entries.map(
                (e) => html`
                  <article>
                    <details>
                      <summary><code>${e.key}</code><small>${formatBytes(e.bytes)}</small></summary>
                      <pre>${e.raw}</pre>
                    </details>
                    <button class="btn ${this.armed === e.key ? 'danger' : ''}" @click=${() => this.arm(e.key)}>
                      ${this.armed === e.key ? '确认删除' : '删除'}
                    </button>
                  </article>
                `,
              )
        }
        <button
          class="btn all ${all ? 'danger' : ''}"
          @click=${() => this.arm('*')}
          ?disabled=${this.entries.length === 0}
        >
          ${iconTrash}${all ? '再点一次，清空全部' : '清空全部数据'}
        </button>
        <p class="note">
          共 ${this.entries.length} 项 · ${formatBytes(total)}<br />
          ${
            isToyHost()
              ? '这里只管本机数据。登录 B站后进度另有云存档，清除后下次进入会自动恢复；排行榜成绩存在平台，不受影响。'
              : '数据只保存在这台设备的浏览器里，删除后不能恢复。'
          }
        </p>
      </sf-page>
    `
  }

  static styles = [
    base,
    buttons,
    css`
      :host {
        display: block;
        height: 100%;
      }

      article {
        display: flex;
        align-items: flex-start;
        gap: var(--s2);
        margin-bottom: var(--s2);
        padding: var(--s2) var(--s2) var(--s2) var(--s4);
        border-radius: 1.5rem;
        background: var(--fill);
      }

      details {
        flex: 1;
        min-width: 0;
      }

      summary {
        display: flex;
        align-items: center;
        gap: var(--s2);
        min-height: var(--tap);
        cursor: pointer;
      }

      code {
        overflow: hidden;
        text-overflow: ellipsis;
        font-family: var(--font-mono);
      }

      small {
        margin-left: auto;
        white-space: nowrap;
        color: var(--ink-2);
      }

      pre {
        margin: 0 0 var(--s2);
        max-height: 14rem;
        overflow: auto;
        white-space: pre-wrap;
        overflow-wrap: anywhere;
        font: var(--t-xs) / 1.5 var(--font-mono);
        -webkit-user-select: text;
        user-select: text;
      }

      .all {
        width: 100%;
        margin-top: var(--s3);
      }

      .empty {
        display: grid;
        justify-items: center;
        gap: var(--s3);
        padding: var(--s6) var(--s4);
        text-align: center;
        color: var(--ink-2);
      }

      .empty .icon {
        width: 2.75rem;
        height: 2.75rem;
        color: var(--accent-text);
      }

      .note {
        margin-top: var(--s3);
        font-size: var(--t-sm);
        line-height: 1.6;
        text-align: center;
        color: var(--ink-2);
      }
    `,
  ]
}

declare global {
  interface HTMLElementTagNameMap {
    'sf-storage': SfStorage
  }
}
