import { LitElement, css, html } from 'lit'
import { customElement, property, query, state } from 'lit/decorators.js'
import { fb } from '../core/feedback.ts'
import { toyCall } from '../toy/sdk.ts'
import { base, buttons } from './shared-styles.ts'
import type { SfSheet } from './sheet.ts'
import './sheet'

@customElement('sf-share-sheet')
export class SfShareSheet extends LitElement {
  @property({ attribute: false }) path = ''
  @state() private qr: string | null = null
  @state() private canShare = false
  @state() private failed = false
  @query('sf-sheet') private sheet!: SfSheet

  protected override firstUpdated() {
    void toyCall((t) => t.isSupport('share')).then((v) => {
      this.canShare = v === true
    })
    void toyCall((t) => t.getQrCode({ path: this.path, size: 480 })).then((r) => {
      if (r) this.qr = r.base64
      else this.failed = true
    })
  }

  private onShare = () => {
    fb.uiClick()
    void toyCall((t) => t.share({ path: this.path }))
  }

  protected override render() {
    return html`
      <sf-sheet label="分享本关" @close=${() => this.dispatchEvent(new CustomEvent('close'))}>
        ${
          this.qr
            ? html`<img class="qr" src=${this.qr} alt="本关二维码" />`
            : html`<div class="qr blank">${this.failed ? '二维码暂时打不开' : '正在生成…'}</div>`
        }
        <p class="tip">让朋友用手机扫一扫，就能玩这一关。</p>
        <div class="actions">
          ${
            this.canShare
              ? html`<button class="btn primary" @click=${this.onShare}>分享到 B站</button>`
              : html`<button class="btn primary" @click=${() => this.sheet.close()}>好的</button>`
          }
        </div>
      </sf-sheet>
    `
  }

  static styles = [
    base,
    buttons,
    css`
      .tip {
        text-align: center;
        line-height: 1.6;
        color: var(--ink-2);
      }

      .qr {
        display: block;
        width: min(13rem, 60vw);
        aspect-ratio: 1;
        height: auto;
        margin: var(--s4) auto var(--s2);
        padding: var(--s2);
        border-radius: 1.25rem;
        background: #fff;
        color: #2c4257;
      }

      .blank {
        display: grid;
        place-content: center;
      }

      .actions {
        display: flex;
        gap: var(--s2);
        margin-top: var(--s4);
      }

      .actions .btn {
        flex: 1;
      }
    `,
  ]
}

declare global {
  interface HTMLElementTagNameMap {
    'sf-share-sheet': SfShareSheet
  }
}
