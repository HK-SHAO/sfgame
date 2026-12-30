import { locale } from '../core/locale.ts'
import { t } from '../ui/messages.ts'
import { LitElement, css, html, nothing } from 'lit'
import { customElement, state } from 'lit/decorators.js'
import { parseLevelText } from '../game/level-format.ts'
import { levelSource } from '../game/levels.ts'
import { LV_RAW_MAX, lvCodec, urlState } from '../game/state.ts'
import { iconAlert, iconCheck } from '../ui/icons.ts'
import { base } from '../ui/shared-styles.ts'

@customElement('sf-level-editor')
export class SfLevelEditor extends LitElement {
  onApply?: (json: string) => void
  @state() private note = ''
  @state() private failed = false

  override connectedCallback() {
    super.connectedCallback()
    window.addEventListener('paste', this.onPaste)
  }

  override disconnectedCallback() {
    window.removeEventListener('paste', this.onPaste)
    super.disconnectedCallback()
  }

  private say(note: string, failed = false) {
    this.note = note
    this.failed = failed
  }

  private currentText(): string | undefined {
    const lv = urlState.get('lv')
    if (lv === null) return undefined
    const src = 'json' in lv ? lv.json : levelSource(lv.id)
    return src && JSON.stringify(JSON.parse(src), null, 2)
  }

  private copy = async () => {
    try {
      await navigator.clipboard.writeText(this.currentText() ?? '')
      this.say(t.editTip)
    } catch {
      this.say(t.blocked, true)
    }
  }

  private load = async () => {
    try {
      this.apply(await navigator.clipboard.readText())
    } catch {
      this.say(t.pasteTip, true)
    }
  }

  private onPaste = (e: ClipboardEvent) => {
    const text = e.clipboardData?.getData('text/plain')
    if (text) this.apply(text)
  }

  private apply(text: string) {
    try {
      const json = JSON.stringify(parseLevelText(text))
      if (lvCodec.encode({ json }).length > LV_RAW_MAX) return this.say(t.tooLarge, true)
      this.say(t.applied)
      this.onApply?.(json)
    } catch (e) {
      this.say(e instanceof Error ? e.message : String(e), true)
    }
  }

  protected override render() {
    return html`
      <div class="row">
        <button @click=${this.copy}>${t.copyLevel}</button>
        <button @click=${this.load}>${t.loadLevel}</button>
        <a
          href=${locale === 'en' ? './skills/level-design/GUIDE.en.md' : './skills/level-design/SKILL.md'}
          target="_blank"
          rel="noopener"
          >${t.guide}</a
        >
      </div>
      ${
        this.note
          ? html`<p class=${this.failed ? 'failed' : ''} role="status">
              ${this.failed ? iconAlert : iconCheck}<span>${this.note}</span>
            </p>`
          : nothing
      }
    `
  }

  static styles = [
    base,
    css`
      :host {
        display: block;
        padding: var(--s1) 0;
        font-size: var(--t-xs);
      }

      .row {
        display: flex;
        gap: var(--s1);
      }

      .row > * {
        flex: auto;
        display: grid;
        place-content: center;
        min-height: var(--tap);
        text-align: center;
        padding: 0 var(--s2);
        border-radius: var(--r-sm);
        background: var(--fill);
        color: inherit;
        font-weight: 600;
        text-decoration: none;
        transition: background-color 260ms var(--ease);
      }

      .row > :hover {
        background: var(--fill-2);
      }

      p {
        display: flex;
        gap: var(--s1);
        padding: var(--s2) var(--s1) var(--s1);
        line-height: 1.5;
        white-space: pre-wrap;
        overflow-wrap: anywhere;
        -webkit-user-select: text;
        user-select: text;
      }

      p .icon {
        width: 1.125rem;
        height: 1.125rem;
      }

      .failed .icon {
        color: var(--hot);
      }
    `,
  ]
}

declare global {
  interface HTMLElementTagNameMap {
    'sf-level-editor': SfLevelEditor
  }
}
