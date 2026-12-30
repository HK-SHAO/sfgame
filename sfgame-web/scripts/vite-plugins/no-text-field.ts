// B站 Toy 没有文本审核接口，故包内不得有任何可输入文字的地方。检查的是产物，第三方依赖也逃不掉
import type { Plugin } from 'vite-plus'

const FIELDS = [
  /<(input|textarea)\b/i,
  /\bcontenteditable\b/i,
  /\bcontentEditable\s*=(?!=)/,
  /createElement\(\s*[`'"](input|textarea)[`'"]/i,
  /\bwindow\.prompt\(|(?<![.\w$])prompt\(/,
  /\bdesignMode\b/,
]

export function findTextField(code: string): string | null {
  for (const f of FIELDS) {
    const m = f.exec(code)
    if (m) return code.slice(Math.max(0, m.index - 40), m.index + 60)
  }
  return null
}

export function noTextField(): Plugin {
  return {
    name: 'no-text-field',
    enforce: 'post',
    generateBundle(_, bundle) {
      for (const [file, out] of Object.entries(bundle)) {
        const code = out.type === 'chunk' ? out.code : typeof out.source === 'string' ? out.source : ''
        const hit = /\.(js|html)$/.test(file) ? findTextField(code) : null
        if (hit) this.error(`${file} contains a text field prohibited by Bilibili Toy — …${hit}…`)
      }
    },
  }
}
