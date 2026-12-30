import { LitElement, css, html } from 'lit'
import { customElement, property } from 'lit/decorators.js'
import { iconDatabase, iconGear, iconNext } from '../ui/icons.ts'
import { base } from '../ui/shared-styles.ts'
import '../ui/page'
import '../ui/about-card'

@customElement('sf-dev-menu')
export class SfDevMenu extends LitElement {
  @property({ attribute: false }) dev = false

  private send(type: string, detail?: unknown) {
    this.dispatchEvent(new CustomEvent(type, { detail }))
  }

  protected override render() {
    return html`
      <sf-page label="开发者页面" @back=${() => this.send('back')}>
        <button role="switch" aria-checked=${this.dev} @click=${() => this.send('toggle-dev', !this.dev)}>
          ${iconGear}
          <p><b>开发者模式</b><small>${this.dev ? '已开启：开发面板、高速档、不限量道具' : '已关闭'}</small></p>
          <i></i>
        </button>
        <button @click=${() => this.send('open-storage')}>
          ${iconDatabase}
          <p><b>存储管理</b><small>查看与清理本机数据</small></p>
          ${iconNext}
        </button>
        <sf-about-card></sf-about-card>
      </sf-page>
    `
  }

  static styles = [
    base,
    css`
      :host {
        display: block;
        height: 100%;
      }

      button {
        display: flex;
        align-items: center;
        gap: var(--s4);
        width: 100%;
        min-height: 4.25rem;
        margin-bottom: var(--s2);
        padding: var(--s2) var(--s4);
        border-radius: 1.375rem;
        background: var(--fill);
        text-align: left;
      }

      p {
        flex: 1;
        display: grid;
        gap: 0.125rem;
      }

      small {
        font-size: var(--t-sm);
        color: var(--ink-2);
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
