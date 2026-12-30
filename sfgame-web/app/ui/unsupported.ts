import { LitElement, css, html } from 'lit'
import { customElement, property } from 'lit/decorators.js'
import { version } from '../../package.json'
import { base } from './shared-styles.ts'
import { iconAlert } from './icons.ts'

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

const UNKNOWN: readonly string[] = ['游戏无法运行', '出现未知错误', '请刷新页面重试，或升级浏览器到最新版']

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
        padding: var(--s4);
      }

      main {
        width: min(26rem, 100%);
        margin: auto;
        padding: var(--s6) var(--s5);
        border-radius: 2rem;
        background: #fff;
        color: #0d2033;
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
        background: #edf2f5;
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
