import { t } from './messages.ts'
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
      else this.note = t.qrFailed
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
      this.note = t.copyFailed
    }
  }

  protected override render() {
    return html`
      <sf-sheet ?wide=${isToyHost()} label=${t.share} @close=${() => this.dispatchEvent(new Event('close'))}>
        <div class=${isToyHost() ? 'split' : ''}>
          <p class="tip">${this.tip}</p>
          ${
            isToyHost()
              ? html`<div class="qr">
                  ${this.qr ? html`<img src=${this.qr} alt=${t.qr} />` : html`<span>${this.note || t.generating}</span>`}
                </div>`
              : nothing
          }
          ${!isToyHost() && this.note ? html`<p class="tip" role="alert">${this.note}</p>` : nothing}
        </div>
        <div slot="actions">${this.renderAction()}</div>
      </sf-sheet>
    `
  }

  private renderAction() {
    if (!isToyHost())
      return html`<button class="btn primary" @click=${this.copy}>
        ${this.copied ? iconCheck : iconShare}${this.copied ? t.copied : t.copyLink}
      </button>`
    return this.canShare
      ? html`<button class="btn primary" @click=${this.share}>${iconShare}${t.shareBili}</button>`
      : html`<button class="btn primary" @click=${() => this.sheet.close()}>${t.ok}</button>`
  }

  static styles = [
    base,
    buttons,
    css`
      .tip {
        font-size: var(--t-md);
        line-height: var(--leading);
        text-wrap: pretty;
        color: var(--ink-2);
      }

      .qr {
        display: grid;
        width: min(14rem, 60vw);
        aspect-ratio: 1;
        margin: var(--s4) auto 0;
        padding: var(--s3);
        border-radius: var(--r-group);
        background: #fff;
        color: #2c4257;
      }

      .qr img,
      .qr span {
        margin: auto;
        width: 100%;
        min-width: 0;
        text-align: center;
        animation: show 420ms var(--ease);
      }

      .btn {
        width: 100%;
        min-height: var(--tap);
      }

      @media (max-height: 460px) and (min-width: 500px) {
        .split {
          display: grid;
          grid-template-columns: 1fr auto;
          align-items: center;
          gap: var(--s4) var(--s5);
        }

        .split .qr {
          width: min(14rem, 44dvh);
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
