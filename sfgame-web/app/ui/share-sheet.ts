import { t } from './messages.ts'
import { LitElement, css, html, nothing } from 'lit'
import { customElement, property, state } from 'lit/decorators.js'
import { fb } from '../core/feedback.ts'
import { isToyHost, toyCommand, toyQuery } from '../toy/sdk.ts'
import { albumSupport, qrImage, saveCode } from '../toy/sharing.ts'
import { TOY_URL } from './promo.ts'
import { iconCheck, iconShare, iconSave } from './icons.ts'
import { base, buttons } from './shared-styles.ts'
import './sheet.ts'

@customElement('sf-share-sheet')
export class SfShareSheet extends LitElement {
  @property() query = ''
  @property() tip = ''
  @state() private qr: string | null = null
  @state() private canShare = false
  @state() private note: 'shareFailed' | 'copyFailed' | 'saveFailed' | '' = ''
  @state() private copied = false
  @state() private saving: 'media' | 'image' | null = null
  @state() private saved = false
  @state() private busy = false
  @state() private qrFailed = false

  private get path() {
    return `index.html?${this.query}`
  }

  private get link() {
    return new URL(`?${this.query}`, isToyHost() ? TOY_URL : location.href).href
  }

  protected override firstUpdated() {
    if (!isToyHost()) {
      this.canShare = typeof navigator.share === 'function'
      return
    }
    void toyQuery((sdk) => sdk.isSupport('share')).then((v) => (this.canShare = v === true))
    void toyQuery((sdk) => sdk.getQrCode({ path: this.path, size: 480 })).then((result) => {
      this.qr = qrImage(result?.base64)
      if (!this.qr) this.qrFailed = true
      else void albumSupport().then((kind) => (this.saving = kind))
    })
  }

  private share = async () => {
    if (this.busy) return
    fb.uiClick()
    this.busy = true
    this.note = ''
    try {
      if (!isToyHost()) await navigator.share({ title: t.brand, url: this.link })
      else if (
        !(await toyCommand(async (sdk) => {
          try {
            await sdk.share({ path: this.path })
          } catch (error) {
            if ((error as { type?: string })?.type !== 'user_denied') throw error
          }
          return true
        }, 30000))
      )
        this.note = 'shareFailed'
    } catch (error) {
      if ((error as Error)?.name !== 'AbortError') this.note = 'shareFailed'
    } finally {
      this.busy = false
    }
  }

  private save = async () => {
    if (!this.saving || !this.qr || this.busy) return
    fb.uiClick()
    this.busy = true
    this.saved = !!(await saveCode(this.qr, this.saving))
    this.note = this.saved ? '' : 'saveFailed'
    this.busy = false
  }

  private imageFailed = () => {
    this.qr = null
    this.qrFailed = true
  }

  private copy = async () => {
    fb.uiClick()
    try {
      await navigator.clipboard.writeText(this.link)
      this.note = ''
      this.copied = true
    } catch {
      this.note = 'copyFailed'
    }
  }

  protected override render() {
    return html`
      <sf-sheet ?wide=${isToyHost()} label=${t.share} @close=${() => this.dispatchEvent(new Event('close'))}>
        <div class=${isToyHost() && !this.qrFailed ? 'split' : ''}>
          <div>
            <p class="tip">${this.tip}</p>
            ${this.qrFailed && !this.note ? html`<p class="tip feedback">${t.qrFailed}</p>` : nothing}
            ${this.note === 'copyFailed' ? html`<p class="link" dir="ltr">${this.link}</p>` : nothing}
            ${this.note ? html`<p class="tip feedback" role="status">${t[this.note]}</p>` : nothing}
          </div>
          ${
            isToyHost() && !this.qrFailed
              ? html`<div class="qr">
                  ${this.qr ? html`<img src=${this.qr} alt=${t.qr} @error=${this.imageFailed} />` : html`<span>${t.generating}</span>`}
                </div>`
              : nothing
          }
        </div>
        <div slot="actions">${this.renderAction()}</div>
      </sf-sheet>
    `
  }

  private renderAction() {
    const save = this.saving && this.qr && this.note !== 'shareFailed' && this.note !== 'copyFailed'
    return html` ${
      save
        ? html`<button
            class="btn ${this.canShare ? '' : 'primary'}"
            ?disabled=${this.busy || this.saved}
            @click=${this.save}
          >
            ${this.saved ? iconCheck : iconSave}${this.saved ? t.savedQr : t.saveQr}
          </button>`
        : html`<button class="btn ${this.canShare ? '' : 'primary'}" @click=${this.copy}>
            ${this.copied ? iconCheck : iconShare}${this.copied ? t.copied : t.copyLink}
          </button>`
    }
    ${this.canShare ? html`<button class="btn primary" ?disabled=${this.busy} @click=${this.share}>${iconShare}${isToyHost() ? t.shareBili : t.share}</button>` : nothing}`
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

      .link {
        margin-top: var(--s2);
        padding: var(--s2);
        border-radius: var(--r-group);
        background: var(--fill);
        font-size: var(--t-sm);
        overflow-wrap: anywhere;
        -webkit-user-select: all;
        user-select: all;
      }

      .feedback {
        margin-top: var(--s2);
      }
      [slot='actions'] {
        display: grid;
        grid-auto-flow: column;
        grid-auto-columns: minmax(0, 1fr);
        gap: var(--s2);
      }
      [slot='actions'] .btn {
        white-space: normal;
        padding-inline: var(--s2);
        font-size: var(--t-sm);
        gap: var(--s1);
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
          width: min(14rem, 44vh);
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
