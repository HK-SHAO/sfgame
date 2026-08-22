import { LitElement, css, html } from 'lit'
import { customElement, property } from 'lit/decorators.js'
import { version } from '../../package.json'
import { boxReset, warmBg } from './shared-styles.ts'

export type UnsupportedReason = 'wasm' | 'webgl' | 'fatal'

const MESSAGES: Record<UnsupportedReason, readonly string[]> = {
  wasm: [
    '此设备无法运行',
    '物理模拟需要 WebAssembly',
    '(Chrome 57+、Safari 11+、Firefox 52+)',
    '请升级浏览器或更换设备后重试',
  ],
  webgl: [
    '此设备无法运行',
    '画面渲染需要 WebGL 2',
    '(Chrome 56+、Safari 15+、Firefox 51+)',
    '请升级浏览器或更换设备后重试',
  ],
  fatal: ['游戏启动失败', '模拟引擎运行出错', '请刷新页面重试'],
}

const UNKNOWN: readonly string[] = [
  '游戏无法运行',
  '出现未知错误',
  '请刷新页面重试，或升级浏览器到最新版',
]

function feature(probe: () => boolean): string {
  try {
    return probe() ? '支持' : '不支持'
  } catch {
    return '未知'
  }
}

function diagLines(): string[] {
  const lines: string[] = []
  try {
    if (navigator.userAgent) lines.push(navigator.userAgent)
  } catch {}
  try {
    lines.push(`屏幕 ${screen.width}×${screen.height} @${window.devicePixelRatio}x`)
  } catch {}
  lines.push(
    `WebAssembly ${feature(() => typeof WebAssembly !== 'undefined')}` +
      ` · WebGL 2 ${feature(() => !!document.createElement('canvas').getContext('webgl2'))}`,
  )
  lines.push(`版本 v${version}`)
  return lines
}

@customElement('sf-unsupported')
export class SfUnsupported extends LitElement {
  @property() reason: UnsupportedReason = 'wasm'
  @property() message = ''

  protected override render() {
    const [title, ...lines] = MESSAGES[this.reason] ?? UNKNOWN
    const diag = this.message ? [`错误：${this.message}`, ...diagLines()] : diagLines()
    return html`
      <main class="page">
        <div class="card">
          <h1>${title}</h1>
          ${lines.map((l) => html`<p>${l}</p>`)}
          <div class="diag">
            ${diag.map((l) => html`<p>${l}</p>`)}
          </div>
        </div>
      </main>
    `
  }

  static styles = [
    boxReset,
    css`
      :host {
        display: block;
        height: 100%;
      }

      .page {
        height: 100%;
        display: flex;
        flex-direction: column;
        overflow: auto;
        padding: var(--page-pad-y) var(--page-pad-x);
        ${warmBg}
      }

      .card {
        margin: auto;
        padding: var(--card-pad);
        text-align: center;
        background: var(--card);
        border: 1px solid rgba(255, 255, 255, 0.6);
        border-radius: var(--r-xl);
        corner-shape: squircle;
        box-shadow: 0 1.125rem 2.75rem rgba(61, 52, 39, 0.1);
      }

      h1 {
        margin: 0 0 0.5rem;
        font-size: 1.25rem;
        font-weight: 700;
      }

      p {
        margin: 0;
        font-size: 0.875rem;
        line-height: 1.7;
        color: var(--ink-soft);
      }

      .diag {
        margin-top: var(--sp-4);
        padding-top: var(--sp-3);
        border-top: 1px solid rgba(61, 52, 39, 0.08);
      }

      .diag p {
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
        font-size: 0.625rem;
        line-height: 1.7;
        color: var(--ink-soft);
        word-break: break-all;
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
