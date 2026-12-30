import { t } from './messages.ts'
import { LitElement, css, html } from 'lit'
import { customElement, property, query, state } from 'lit/decorators.js'
import { fb } from '../core/feedback.ts'
import { glass } from './glass.ts'
import { iconClose } from './icons.ts'
import { base, panel } from './shared-styles.ts'

const LEAVE_MS = 260
let open = 0

const veilPage = (d: 1 | -1) => {
  open += d
  document.documentElement.toggleAttribute('data-sheet', open > 0)
}

@customElement('sf-sheet')
export class SfSheet extends LitElement {
  @property() label = ''
  @property({ type: Boolean, reflect: true }) wide = false
  @state() private leaving = false
  @query('.card') private card!: HTMLElement
  private returnTo: HTMLElement | null = null
  private timer = 0
  private held = false

  private letGo() {
    if (this.held) veilPage(-1)
    this.held = false
  }

  override connectedCallback() {
    super.connectedCallback()
    this.leaving = false
    this.held = true
    veilPage(1)
    let active = document.activeElement
    while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement
    this.returnTo = active instanceof HTMLElement ? active : null
    window.addEventListener('keydown', this.onKey, true)
  }

  override disconnectedCallback() {
    window.removeEventListener('keydown', this.onKey, true)
    clearTimeout(this.timer)
    this.letGo()
    this.returnTo?.focus({ preventScroll: true })
    super.disconnectedCallback()
  }

  protected override firstUpdated() {
    this.card.focus({ preventScroll: true })
  }

  close = () => {
    if (this.leaving) return
    fb.uiClick()
    this.leaving = true
    this.letGo()
    this.timer = window.setTimeout(() => this.dispatchEvent(new Event('close')), LEAVE_MS)
  }

  private onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopImmediatePropagation()
      this.close()
    } else if (e.key === 'Tab') {
      const stops = [...this.querySelectorAll<HTMLElement>('a[href], button:not(:disabled)')]
      stops.push(this.renderRoot.querySelector<HTMLElement>('.x')!)
      const root = this.getRootNode() as Document | ShadowRoot
      const now = this.shadowRoot!.activeElement?.classList.contains('x')
        ? stops.length - 1
        : stops.indexOf(root.activeElement as HTMLElement)
      e.preventDefault()
      const start = now === -1 && e.shiftKey ? 0 : now
      stops[(start + (e.shiftKey ? -1 : 1) + stops.length) % stops.length]?.focus()
    } else {
      e.stopPropagation()
    }
  }

  private onScrim = (e: Event) => {
    if (e.target === e.currentTarget) this.close()
  }

  protected override render() {
    return html`
      <div class="scrim ${this.leaving ? 'leaving' : ''}" @click=${this.onScrim}>
        <section
          ${glass('panel')}
          class="card panel"
          role="dialog"
          aria-modal="true"
          aria-label=${this.label}
          tabindex="-1"
        >
          <header>
            <h2>${this.label}</h2>
            <button class="x" @click=${this.close} aria-label=${t.close}>${iconClose}</button>
          </header>
          <div class="body scroll"><slot></slot></div>
          <slot name="actions"></slot>
        </section>
      </div>
    `
  }

  static styles = [
    base,
    panel,
    css`
      :host {
        position: fixed;
        inset: 0;
        z-index: 20;
        --ui: 1;
        --shown: 1;
        pointer-events: auto;
      }

      .scrim {
        position: absolute;
        inset: 0;
        display: flex;
        padding: var(--frame);
        animation: fade 260ms var(--ease);
        transition:
          opacity ${LEAVE_MS}ms var(--ease),
          --glass ${LEAVE_MS}ms var(--ease);
      }

      .card {
        width: min(27rem, 100%);
        margin: auto;
        outline: none;
        animation: rise 520ms var(--glide);
        transition: transform ${LEAVE_MS}ms var(--ease);
      }

      .leaving {
        --glass: 0;
        opacity: 0;
        pointer-events: none;
      }

      .leaving .card {
        transform: translateY(1rem) scale(0.98);
      }

      .x {
        display: grid;
        width: var(--tap);
        margin-right: calc(var(--s4) - var(--panel-pad));
      }

      ::slotted([slot='actions']) {
        flex: none;
        margin: 0 var(--panel-pad) var(--panel-pad);
      }

      .x .icon {
        margin: auto;
      }

      @media (max-height: 460px) {
        :host([wide]) .card {
          width: min(44rem, 100%);
        }
      }

      @media (max-width: 480px) and (orientation: portrait) {
        .card {
          margin-bottom: 0;
        }
      }

      @keyframes fade {
        from {
          --glass: 0;
          opacity: 0;
        }
      }

      @keyframes rise {
        from {
          transform: translateY(2.5rem) scale(0.94);
        }
      }
    `,
  ]
}

declare global {
  interface HTMLElementTagNameMap {
    'sf-sheet': SfSheet
  }
}
