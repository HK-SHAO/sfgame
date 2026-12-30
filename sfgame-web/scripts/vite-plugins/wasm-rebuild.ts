import type { Plugin } from 'vite-plus'
import { join, resolve } from 'node:path'
import { compileWasm } from '../build-wasm.ts'

export function wasmRebuild(): Plugin {
  const moonDir = resolve('moon')
  let timer: ReturnType<typeof setTimeout> | null = null
  let compiling = false
  let pending = false

  const schedule = () => {
    if (timer) clearTimeout(timer)
    timer = setTimeout(run, 80)
  }

  async function run() {
    timer = null
    if (compiling) {
      pending = true
      return
    }
    compiling = true
    try {
      await compileWasm()
    } finally {
      // 编译抛错也必须复位：否则 compiling 恒 true，后续变更全被吞进 pending，重建链静默失效
      compiling = false
    }
    if (pending) {
      pending = false
      schedule()
    }
  }

  return {
    name: 'wasm-rebuild',
    // vitest 也以 serve 模式加载配置，apply: 'serve' 会误伤
    apply: ({ mode }) => mode === 'development',
    async configureServer(server) {
      if (!(await compileWasm())) {
        throw new Error('[wasm] Initial build failed. Check moon/ sources.')
      }
      server.watcher.on('all', (event, p) => {
        // 新增或删除源文件只发 add/unlink
        if (event !== 'add' && event !== 'change' && event !== 'unlink') return
        const inMoon = p.startsWith(moonDir) && (p.endsWith('.mbt') || p.endsWith('moon.pkg') || p.endsWith('moon.mod'))
        if (inMoon || p === resolve(join('scripts', 'build-wasm.ts'))) {
          schedule()
        }
      })
    },
  }
}
