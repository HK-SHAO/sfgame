import { LitElement, css, html, nothing, type PropertyValues } from 'lit'
import { customElement, property, state } from 'lit/decorators.js'
import { fb } from '../core/feedback.ts'
import { decodeStateCode, stateQuery, type StateCode } from '../game/state.ts'
import { isToyHost, toyCall } from '../toy/sdk.ts'
import { boxReset, buttonReset } from './shared-styles.ts'

@customElement('sf-code-sheet')
export class SfCodeSheet extends LitElement {
  @property({ type: String }) code = ''
  @state() private value = ''
  @state() private error = ''
  @state() private qr = ''
  private alive = true

  override connectedCallback() {
    super.connectedCallback()
    this.value = this.code
    window.addEventListener('keydown', this.onWindowKey, true)
  }

  override disconnectedCallback() {
    super.disconnectedCallback()
    this.alive = false
    window.removeEventListener('keydown', this.onWindowKey, true)
  }

  private onWindowKey = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return
    e.stopImmediatePropagation()
    this.close()
  }

  protected override firstUpdated(_changed: PropertyValues) {
    const q = stateQuery()
    if (!isToyHost() || !q) return
    void toyCall((t) => t.getQrCode({ path: `index.html?${q}`, size: 256 })).then((r) => {
      if (this.alive && r) this.qr = r.base64
    })
  }

  private close = () => {
    fb.uiClick()
    this.dispatchEvent(new Event('close'))
  }

  private onInput = (e: InputEvent) => {
    this.value = (e.target as HTMLTextAreaElement).value
    if (this.error) this.error = ''
  }

  private apply = () => {
    const parsed = decodeStateCode(this.value)
    if (!parsed) {
      this.error = '关卡码无法识别，请检查后再试'
      return
    }
    fb.uiEnter()
    this.dispatchEvent(new CustomEvent<StateCode>('apply', { detail: parsed }))
  }

  protected override render() {
    const toy = isToyHost()
    return html`
      <div class="scrim" @click=${this.close}>
        <div
          class="card"
          role="dialog"
          aria-modal="true"
          aria-label="关卡码"
          @click=${(e: Event) => e.stopPropagation()}
        >
          <h2>关卡码</h2>
          <p class="tip">
            ${toy ? '长按复制或扫码，把当前摆法分享给他人' : '复制分享给他人；修改后应用，还原关卡状态。'}
          </p>
          ${toy
            ? html`<p class="code">${this.value}</p>`
            : html`<input
                type="text"
                spellcheck="false"
                autocapitalize="off"
                autocomplete="off"
                aria-label="关卡码文本"
                .value=${this.value}
                @input=${this.onInput}
              />`}${this.qr
            ? html`
                <div class="qr">
                  <img src=${this.qr} alt="二维码：扫码在手机打开当前摆法" width="256" height="256" />
                  <p>扫码在手机接力此摆法</p>
                </div>
              `
            : nothing}
          ${this.error ? html`<p class="err" role="alert">${this.error}</p>` : nothing}
          <div class="actions">
            <button class=${toy ? 'primary' : 'ghost'} @click=${this.close}>关闭</button>
            ${toy ? nothing : html`<button class="primary" @click=${this.apply}>应用</button>`}
          </div>
        </div>
      </div>
    `
  }

  static styles = [
    boxReset,
    buttonReset,
    css`
      :host {
        display: block;
      }

      .scrim {
        position: fixed;
        inset: 0;
        z-index: 40;
        display: flex;
        padding: calc(var(--page-pad-y) + env(safe-area-inset-top, 0px))
          calc(var(--page-pad-x) + env(safe-area-inset-right, 0px))
          calc(var(--page-pad-y) + env(safe-area-inset-bottom, 0px))
          calc(var(--page-pad-x) + env(safe-area-inset-left, 0px));
        background: var(--scrim);
        animation: code-fade 200ms ease-out;
      }

      .card {
        width: 100%;
        max-width: var(--maxw-dialog);
        margin: auto;
        padding: var(--sp-4) var(--sp-5);
        background: var(--card);
        backdrop-filter: var(--blur-glass);
        -webkit-backdrop-filter: var(--blur-glass);
        border: 1px solid rgba(255, 255, 255, 0.7);
        border-radius: var(--r-xl);
        corner-shape: squircle;
        box-shadow: var(--shadow-overlay);
        animation: code-pop 280ms cubic-bezier(0.3, 1.35, 0.5, 1);
      }

      h2 {
        margin: 0;
        font-size: 1.125rem;
        font-weight: 700;
        text-align: center;
      }

      .tip {
        margin: var(--sp-1-5) 0 var(--sp-3);
        font-size: 0.75rem;
        line-height: 1.6;
        color: var(--ink-soft);
        text-align: center;
      }

      input {
        display: block;
        width: 100%;
        padding: var(--sp-2-5) var(--sp-3);
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        font-size: max(1rem, 16px);
        line-height: 1.6;
        color: var(--ink);
        background: rgba(255, 253, 248, 0.7);
        border: 1px solid var(--glass-line);
        border-radius: var(--r-md);
        corner-shape: squircle;
      }

      input:focus {
        outline: 2px solid rgba(255, 90, 60, 0.5);
        outline-offset: -1px;
      }

      .code {
        margin: 0;
        padding: var(--sp-2-5) var(--sp-3);
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        font-size: max(1rem, 16px);
        line-height: 1.6;
        text-align: left;
        word-break: break-all;
        max-height: 8rem;
        overflow: auto;
        color: var(--ink);
        background: rgba(255, 253, 248, 0.7);
        border: 1px solid var(--glass-line);
        border-radius: var(--r-md);
        corner-shape: squircle;
        -webkit-user-select: all;
        user-select: all;
      }

      .qr {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: var(--sp-1-5);
        margin-top: var(--sp-3);
      }

      .qr img {
        width: 8rem;
        height: 8rem;
        background: #fff;
        border-radius: var(--r-md);
        corner-shape: squircle;
      }

      .qr p {
        margin: 0;
        font-size: 0.75rem;
        color: var(--ink-soft);
      }

      .err {
        margin: var(--sp-2) 0 0;
        font-size: 0.75rem;
        font-weight: 600;
        color: var(--hot);
        text-align: center;
      }

      .actions {
        display: flex;
        gap: var(--sp-3);
        margin-top: var(--sp-4);
      }

      button {
        flex: 1;
        padding: var(--sp-2-5) var(--sp-4);
        font-size: 0.875rem;
        font-weight: 600;
        border-radius: var(--r-md);
        corner-shape: squircle;
        transition: transform 100ms ease-out, background 120ms ease-out;
      }

      .ghost {
        color: var(--ink-soft);
        background: rgba(61, 52, 39, 0.05);
      }

      .ghost:hover {
        background: rgba(61, 52, 39, 0.1);
      }

      .primary {
        color: var(--ink);
        background: var(--ink-wash);
      }

      .primary:hover {
        background: rgba(61, 52, 39, 0.12);
      }

      @keyframes code-fade {
        from {
          opacity: 0;
        }
      }

      @keyframes code-pop {
        from {
          opacity: 0;
          transform: scale(0.9);
        }
      }
    `,
  ]
}

declare global {
  interface HTMLElementTagNameMap {
    'sf-code-sheet': SfCodeSheet
  }
}
