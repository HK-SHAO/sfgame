import { LitElement, css, html, nothing } from 'lit'
import { customElement, property, state } from 'lit/decorators.js'
import { fb } from '../core/feedback.ts'
import { toyCall } from '../toy/sdk.ts'
import { boxReset, buttonReset } from './shared-styles.ts'

@customElement('sf-share-sheet')
export class SfShareSheet extends LitElement {
  @property({ attribute: false }) path = ''
  @state() private qr: string | null = null
  @state() private canShare = false
  @state() private failed = false

  override connectedCallback() {
    super.connectedCallback()
    window.addEventListener('keydown', this.onWindowKey, true)
  }

  override disconnectedCallback() {
    window.removeEventListener('keydown', this.onWindowKey, true)
    super.disconnectedCallback()
  }

  private onWindowKey = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return
    e.stopImmediatePropagation()
    this.onClose()
  }

  override firstUpdated() {
    void toyCall((t) => t.isSupport('share')).then((v) => {
      this.canShare = v === true
    })
    void toyCall((t) => t.getQrCode({ path: this.path, size: 480 })).then((r) => {
      if (r) this.qr = r.base64
      else this.failed = true
    })
  }

  private onClose = () => this.dispatchEvent(new CustomEvent('close'))

  private onShare = () => {
    fb.uiClick()
    void toyCall((t) => t.share({ path: this.path }))
  }

  protected override render() {
    return html`
      <div class="scrim" @click=${this.onClose}>
        <div class="sheet" role="dialog" aria-label="分享" @click=${(e: Event) => e.stopPropagation()}>
          <h3>分享本关</h3>
          ${this.qr
            ? html`<img class="qr" src=${this.qr} alt="关卡二维码" />`
            : html`<div class="qr blank">${this.failed ? '二维码暂不可用' : '生成中…'}</div>`}
          <p class="hint">扫码在手机打开本关，或分享给好友</p>
          <div class="actions">
            ${this.canShare
              ? html`<button class="primary" @click=${this.onShare}>分享到 B站</button>`
              : nothing}
            <button class="ghost" @click=${this.onClose}>关闭</button>
          </div>
        </div>
      </div>
    `
  }

  static styles = [
    boxReset,
    buttonReset,
    css`
      .scrim {
        position: absolute;
        inset: 0;
        z-index: 6;
        display: flex;
        padding: calc(var(--page-pad-y) + env(safe-area-inset-top, 0px))
          calc(var(--page-pad-x) + env(safe-area-inset-right, 0px))
          calc(var(--page-pad-y) + env(safe-area-inset-bottom, 0px))
          calc(var(--page-pad-x) + env(safe-area-inset-left, 0px));
        background: var(--scrim);
        animation: sheet-fade 200ms ease-out;
      }

      .sheet {
        width: 100%;
        max-width: var(--maxw-dialog);
        margin: auto;
        padding: var(--card-pad);
        text-align: center;
        background: var(--card);
        backdrop-filter: var(--blur-glass);
        -webkit-backdrop-filter: var(--blur-glass);
        border: 1px solid rgba(255, 255, 255, 0.7);
        border-radius: var(--r-xl);
        corner-shape: squircle;
        box-shadow: 0 1.5rem 3.75rem rgba(61, 52, 39, 0.22);
        animation: sheet-pop 300ms cubic-bezier(0.3, 1.35, 0.5, 1);
      }

      h3 {
        margin: 0 0 var(--sp-4);
        font-size: 1.125rem;
        font-weight: 700;
      }

      .qr {
        display: block;
        width: min(60vw, 13rem);
        aspect-ratio: 1;
        margin: 0 auto;
        border-radius: var(--r-lg);
        corner-shape: squircle;
        background: #fff;
        border: 1px solid rgba(61, 52, 39, 0.1);
      }

      .qr.blank {
        display: grid;
        place-items: center;
        font-size: 0.8125rem;
        color: var(--ink-soft);
      }

      .hint {
        margin: var(--sp-3) 0 var(--sp-4);
        font-size: 0.75rem;
        line-height: 1.6;
        color: var(--ink-soft);
      }

      .actions {
        display: flex;
        flex-direction: column;
        gap: var(--sp-2-5);
        max-width: var(--maxw-actions);
        margin: 0 auto;
      }

      button {
        padding: var(--ctl-pad);
        font-size: 0.875rem;
        font-weight: 600;
        border-radius: var(--r-lg);
        corner-shape: squircle;
        transition: transform 100ms ease-out, background 120ms ease-out;
      }

      button:active {
        transform: scale(0.97);
      }

      .primary {
        background: linear-gradient(180deg, #ff7a52, #ff5a3c);
        color: #fff;
        box-shadow: 0 6px 16px rgba(255, 90, 60, 0.35);
      }

      .primary:hover {
        background: linear-gradient(180deg, #ff8a64, #ff6a4e);
      }

      .ghost {
        background: var(--ink-wash);
        color: var(--ink);
      }

      @keyframes sheet-pop {
        from {
          opacity: 0;
          transform: scale(0.88);
        }
        to {
          opacity: 1;
          transform: scale(1);
        }
      }

      @keyframes sheet-fade {
        from {
          opacity: 0;
        }
        to {
          opacity: 1;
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
