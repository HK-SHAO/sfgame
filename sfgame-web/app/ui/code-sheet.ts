import { LitElement, css, html, nothing, type PropertyValues } from 'lit'
import { customElement, property, query, state } from 'lit/decorators.js'
import { fb } from '../core/feedback.ts'
import { decodeStateCode, stateQuery, type StateCode } from '../game/state.ts'
import { isToyHost, toyCall } from '../toy/sdk.ts'
import { base, buttons } from './shared-styles.ts'
import { iconCheck, iconShare } from './icons.ts'
import type { SfSheet } from './sheet.ts'
import './sheet'

@customElement('sf-code-sheet')
export class SfCodeSheet extends LitElement {
  @property({ type: String }) code = ''
  @state() private value = ''
  @state() private error = ''
  @state() private qr = ''
  @state() private copied = false
  @query('sf-sheet') private sheet!: SfSheet
  private alive = true

  override connectedCallback() {
    super.connectedCallback()
    this.value = this.code
  }

  override disconnectedCallback() {
    super.disconnectedCallback()
    this.alive = false
  }

  protected override firstUpdated(_changed: PropertyValues) {
    const q = stateQuery()
    if (!isToyHost() || !q) return
    void toyCall((t) => t.getQrCode({ path: `index.html?${q}`, size: 256 })).then((r) => {
      if (this.alive && r) this.qr = r.base64
    })
  }

  private copy = () => {
    void navigator.clipboard?.writeText(this.value).then(
      () => (this.copied = true),
      () => (this.error = '复制失败，请手动选中文字复制'),
    )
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
      <sf-sheet label="关卡码" @close=${() => this.dispatchEvent(new Event('close'))}>
        <p class="tip">
          ${toy ? '长按下面的文字复制，发给朋友就能看到你的摆法。' : '复制发给朋友，就能看到你的摆法；也可以粘贴别人的码。'}
        </p>
        ${
          toy
            ? html`<p class="code">${this.value}</p>`
            : html`<input
                class="code"
                type="text"
                spellcheck="false"
                autocapitalize="off"
                autocomplete="off"
                aria-label="关卡码"
                .value=${this.value}
                @input=${this.onInput}
              />`
        }
        ${this.qr ? html`<img class="qr" src=${this.qr} alt="二维码：用手机扫码打开这个摆法" />` : nothing}
        ${this.error ? html`<p class="err" role="alert">${this.error}</p>` : nothing}
        <div class="actions">
          ${
            toy
              ? html`<button class="btn primary" @click=${() => this.sheet.close()}>好的</button>`
              : html`
                  <button class="btn" @click=${this.copy}>
                    ${this.copied ? iconCheck : iconShare}${this.copied ? '已复制' : '复制'}
                  </button>
                  <button class="btn primary" @click=${this.apply}>使用这个码</button>
                `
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
        line-height: 1.6;
        color: var(--ink-2);
      }

      .code {
        width: 100%;
        margin-top: var(--s4);
        padding: 0.875rem var(--s4);
        border: 0.125rem solid var(--line);
        border-radius: 1.25rem;
        background: var(--paper);
        font: 1rem / 1.5 var(--font-mono);
        overflow-wrap: anywhere;
        -webkit-user-select: text;
        user-select: text;
      }

      .err {
        margin-top: var(--s2);
        padding: var(--s2) var(--s3);
        border-radius: 1rem;
        background: #fff;
        color: #b3260a;
        font-weight: 600;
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
    'sf-code-sheet': SfCodeSheet
  }
}
