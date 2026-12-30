import { LitElement, css, html, nothing } from 'lit'
import { customElement, state } from 'lit/decorators.js'
import { parseLevelText } from '../game/level-format.ts'
import { levelSource } from '../game/levels.ts'
import { urlState } from '../game/state.ts'
import { isToyHost } from '../toy/sdk.ts'
import { iconAlert, iconNext } from '../ui/icons.ts'
import { base } from '../ui/shared-styles.ts'

@customElement('sf-level-editor')
export class SfLevelEditor extends LitElement {
  onApply?: (json: string) => void
  @state() private expanded = false
  @state() private editorText = ''
  @state() private error = ''

  static styles = [
    base,
    css`
      :host {
        display: block;
        color-scheme: light;
      }

      button,
      textarea {
        font-family: inherit;
        color: inherit;
      }

      .note {
        margin: 0;
        padding: var(--s1) var(--s2);
        font-size: 0.8125rem;
        line-height: 1.5;
        opacity: 0.6;
        -webkit-user-select: none;
        user-select: none;
      }

      .toggle {
        display: flex;
        align-items: center;
        gap: 0.375rem;
        width: 100%;
        padding: var(--s1) var(--s2);
        border: none;
        border-radius: var(--r-sm);
        background: transparent;
        color: inherit;
        font-size: 0.8125rem;
        line-height: 1.5;
        text-align: left;
        cursor: pointer;
        -webkit-user-select: none;
        user-select: none;
      }

      .toggle:hover {
        background: var(--dev-hover);
      }

      .toggle svg {
        flex: none;
        width: 0.75rem;
        height: 0.75rem;
        opacity: 0.75;
        transition: transform 150ms ease;
      }

      .toggle[aria-expanded='true'] svg {
        transform: rotate(90deg);
      }

      textarea {
        width: 100%;
        box-sizing: border-box;
        padding: var(--s1) var(--s2);
        border: 1px solid var(--dev-hairline);
        border-radius: var(--r-sm);
        background: var(--dev-input);
        color: inherit;
        font-size: 0.8125rem;
        line-height: 1.5;
        resize: vertical;
        min-height: 6rem;
        max-height: 40vh;
        touch-action: auto;
        user-select: text;
        white-space: pre;
        overflow: auto;
      }

      .row {
        display: flex;
        gap: var(--s2);
      }

      .row :is(button, a) {
        flex: 1;
        padding: var(--s1) var(--s2);
        border: none;
        border-radius: var(--r-sm);
        font-size: 0.8125rem;
        cursor: pointer;
        -webkit-user-select: none;
        user-select: none;
        transition:
          background-color 140ms ease-out,
          transform 160ms ease-out;
      }

      .row a {
        display: flex;
        align-items: center;
        justify-content: center;
        color: inherit;
        text-decoration: none;
        background: var(--dev-hover);
      }

      .apply {
        color: var(--dev-accent-fg);
        background: var(--dev-accent-bg);
      }

      .cancel {
        color: inherit;
        background: var(--dev-hover);
      }

      .row :is(button, a):hover {
        background: var(--fill-2);
      }

      .row :is(button, a):active {
        transform: scale(0.97);
        transition-duration: 0s;
      }

      .row .apply:hover {
        background: rgba(255, 233, 201, 0.8);
      }

      .row .apply:active {
        background: rgba(255, 233, 201, 0.68);
      }

      .error {
        display: flex;
        align-items: flex-start;
        gap: 0.375rem;
        margin: 0 0 var(--s2);
        padding: var(--s2);
        font-size: 0.8125rem;
        font-weight: 500;
        line-height: 1.5;
        color: var(--dev-error);
        background: rgba(255, 180, 160, 0.16);
        border: 1px solid rgba(255, 180, 160, 0.42);
        border-radius: var(--r-sm);
        white-space: pre-wrap;
        word-break: break-all;
        user-select: text;
      }

      .error svg {
        flex: none;
        width: 0.875rem;
        height: 0.875rem;
        margin-top: var(--sp-0-5);
      }
    `,
  ]

  protected override render() {
    if (isToyHost()) return html`<p class="note">哔哩哔哩 Toy 版本暂不提供关卡编辑。</p>`
    return html`
      <button class="toggle" @click=${this.toggle} aria-expanded=${this.expanded}>
        ${iconNext}
        <span>关卡编辑</span>
      </button>
      ${
        this.expanded
          ? html`
              <textarea
                name="dev-level-json"
                rows="10"
                spellcheck="false"
                .value=${this.editorText}
                @input=${this.onInput}
              ></textarea>
              ${this.error ? html`<p class="error" role="alert">${iconAlert}<span>${this.error}</span></p>` : nothing}
              <div class="row">
                <button class="apply" @click=${this.confirm}>确认生效</button>
                <button class="cancel" @click=${this.collapse}>取消</button>
                <a class="guide" href="./skills/level-design/SKILL.md" target="_blank" rel="noopener">创作技能</a>
              </div>
            `
          : nothing
      }
    `
  }

  private toggle() {
    this.expanded = !this.expanded
    if (this.expanded) {
      this.error = ''
      this.editorText = this.currentText() ?? ''
    }
  }

  private currentText(): string | undefined {
    const lv = urlState.get('lv')
    if (lv === null) return undefined
    const src = 'json' in lv ? lv.json : levelSource(lv.id)
    if (!src) return undefined
    try {
      return JSON.stringify(JSON.parse(src), null, 2)
    } catch {
      return undefined
    }
  }

  private collapse() {
    this.expanded = false
    this.error = ''
  }

  private onInput(e: Event) {
    this.editorText = (e.target as HTMLTextAreaElement).value
  }

  private confirm() {
    try {
      const json = JSON.stringify(parseLevelText(this.editorText))
      this.onApply?.(json)
      this.error = ''
    } catch (e) {
      this.error = e instanceof Error ? e.message : String(e)
    }
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sf-level-editor': SfLevelEditor
  }
}
