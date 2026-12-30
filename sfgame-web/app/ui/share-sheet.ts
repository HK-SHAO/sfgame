import { LitElement, css, html, nothing } from 'lit'
import { customElement, property, query, state } from 'lit/decorators.js'
import { fb } from '../core/feedback.ts'
import { isToyHost, toyCall, toyQuery } from '../toy/sdk.ts'
import { iconCheck, iconShare } from './icons.ts'
import { base, buttons } from './shared-styles.ts'
import type { SfSheet } from './sheet.ts'
import './sheet.ts'

@customElement('sf-share-sheet')
export class SfShareSheet extends LitElement {
  @property() query = ''
  @property() tip = ''
  @state() private qr: string | null = null
  @state() private canShare = false
  @state() private note = ''
  @state() private copied = false
  @query('sf-sheet') private sheet!: SfSheet

  private get path() {
    return `index.html?${this.query}`
  }

  protected override firstUpdated() {
    if (!isToyHost()) return
    void toyCall((t) => t.isSupport('share')).then((v) => (this.canShare = v === true))
    void toyQuery((t) => t.getQrCode({ path: this.path, size: 480 })).then((r) => {
      if (r) this.qr = r.base64
      else this.note = '二维码暂时打不开'
    })
  }

  private share = () => {
    fb.uiClick()
    void toyCall((t) => t.share({ path: this.path }))
  }

  private copy = async () => {
    fb.uiClick()
    try {
      await navigator.clipboard.writeText(new URL(`?${this.query}`, location.href).href)
      this.copied = true
    } catch {
      this.note = '浏览器不让复制，请直接复制地址栏里的网址'
    }
  }

  protected override render() {
    return html`
      <sf-sheet ?wide=${isToyHost()} label="分享" @close=${() => this.dispatchEvent(new Event('close'))}>
        <div class=${isToyHost() ? 'split' : ''}>
          <p class="tip">${this.tip}</p>
          ${
            isToyHost()
              ? html`<div class="qr">
                  ${this.qr ? html`<img src=${this.qr} alt="二维码，用手机扫一扫打开" />` : html`<span>${this.note || '正在生成…'}</span>`}
                </div>`
              : nothing
          }
          ${!isToyHost() && this.note ? html`<p class="tip" role="alert">${this.note}</p>` : nothing}
          ${this.renderAction()}
        </div>
      </sf-sheet>
    `
  }

  private renderAction() {
    if (!isToyHost())
      return html`<button class="btn primary" @click=${this.copy}>
        ${this.copied ? iconCheck : iconShare}${this.copied ? '链接已复制' : '复制链接'}
      </button>`
    return this.canShare
      ? html`<button class="btn primary" @click=${this.share}>${iconShare}分享到 B站</button>`
      : html`<button class="btn primary" @click=${() => this.sheet.close()}>好的</button>`
  }

  static styles = [
    base,
    buttons,
    css`
      .tip {
        font-size: var(--t-md);
        line-height: 1.6;
        text-wrap: pretty;
        color: var(--ink-2);
      }

      .qr {
        display: grid;
        width: min(14rem, 60vw);
        aspect-ratio: 1;
        margin: var(--s4) auto 0;
        padding: var(--s3);
        border-radius: 1.5rem;
        background: #fff;
        color: #2c4257;
      }

      .qr img,
      .qr span {
        margin: auto;
        max-width: 100%;
        animation: show 420ms var(--ease);
      }

      .btn {
        width: 100%;
        margin-top: var(--s5);
      }

      @media (max-height: 460px) {
        .split {
          display: grid;
          grid-template: 1fr auto / 1fr auto;
          column-gap: var(--s5);
        }

        .split .qr {
          grid-area: 1 / 2 / 3 / 3;
          margin: 0;
        }

        .split .btn {
          grid-area: 2 / 1;
          margin: 0;
        }
      }

      @keyframes show {
        from {
          opacity: 0;
        }
      }
    `,
  ]
}

declare global {
  interface HTMLElementTagNameMap {
    'sf-share-sheet': SfShareSheet
  }
}
