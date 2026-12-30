import { t } from './messages.ts'
import { LitElement, css, html } from 'lit'
import { customElement, property } from 'lit/decorators.js'
import { version } from '../../package.json'
import { base } from './shared-styles.ts'
import { iconAlert } from './icons.ts'

export type UnsupportedReason = 'wasm' | 'webgl' | 'fatal'

const messages = (): Record<UnsupportedReason, readonly string[]> => ({
  wasm: [t.unsupported, t.wasm, t.upgrade],
  webgl: [t.unsupported, t.webgl, t.upgrade],
  fatal: [t.startup, t.failure, t.reload],
})

function feature(probe: () => boolean): string {
  try {
    return probe() ? t.yes : t.no
  } catch {
    return t.unknown
  }
}

function diagLines(): string[] {
  const lines: string[] = []
  try {
    if (navigator.userAgent) lines.push(navigator.userAgent)
  } catch {}
  try {
    lines.push(`${t.screen} ${screen.width}×${screen.height} @${window.devicePixelRatio}x`)
  } catch {}
  lines.push(
    `WebAssembly ${feature(() => typeof WebAssembly !== 'undefined')}` +
      ` · WebGL 2 ${feature(() => !!document.createElement('canvas').getContext('webgl2'))}`,
  )
  lines.push(`${t.version} v${version}`)
  return lines
}

@customElement('sf-unsupported')
export class SfUnsupported extends LitElement {
  @property() reason: UnsupportedReason = 'wasm'
  @property() message = ''

  protected override render() {
    const [title, ...lines] = messages()[this.reason] ?? [t.cannotRun, t.unknownError, t.tryAgain]
    const diag = this.message ? [`${t.error} — ${this.message}`, ...diagLines()] : diagLines()
    return html`
      <main>
        ${iconAlert}
        <h1 class="title-font">${title}</h1>
        ${lines.map((l) => html`<p>${l}</p>`)}
        <pre>${diag.join('\n')}</pre>
      </main>
    `
  }

  static styles = [
    base,
    css`
      :host {
        display: flex;
        height: 100%;
        overflow-y: auto;
        padding: var(--frame);
      }

      main {
        min-width: 0;
        width: min(26rem, 100%);
        margin: auto;
        padding: var(--s6) var(--panel-pad);
        border-radius: var(--r-panel);
        background: var(--paper);
        color: var(--ink);
        line-height: 1.7;
        text-align: center;
      }

      .icon {
        width: 3rem;
        height: 3rem;
        margin: 0 auto var(--s3);
        color: var(--hot);
      }

      h1 {
        margin-bottom: var(--s2);
        font-size: var(--t-xl);
      }

      pre {
        margin: var(--s4) 0 0;
        padding: var(--s3);
        border-radius: 1rem;
        background: color-mix(in srgb, var(--ink) 6%, var(--paper));
        font: var(--t-xs) / 1.6 var(--font-mono);
        white-space: pre-wrap;
        overflow-wrap: anywhere;
        text-align: left;
        -webkit-user-select: text;
        user-select: text;
      }
    `,
  ]
}

declare global {
  interface HTMLElementTagNameMap {
    'sf-unsupported': SfUnsupported
  }
}
