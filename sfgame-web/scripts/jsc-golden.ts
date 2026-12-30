import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { build } from 'vite-plus'

// Safari 的 JSC 曾误编译本内核的 SIMD 路径；macOS 自带的 jsc 是唯一与 Safari 同源、无需浏览器的验证通道。
const JSC = '/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc'

if (!existsSync(JSC)) {
  if (process.env.REQUIRE_JSC === '1') throw new Error('JavaScriptCore is required on this runner')
  console.log('[jsc] Skipped. JavaScriptCore requires macOS.')
  process.exit(0)
}

const root = join(import.meta.dirname, '..')
const tmp = mkdtempSync(join(tmpdir(), 'sf-jsc-'))
try {
  const entry = join(root, 'tests/golden-jsc.ts')
  const out = await build({
    configFile: false,
    root,
    logLevel: 'error',
    build: { write: false, minify: false, target: 'es2023', lib: { entry, formats: ['iife'], name: 'golden' } },
  })
  const [chunk] = (Array.isArray(out) ? out[0] : (out as Extract<typeof out, { output: unknown }>)).output
  if (chunk.type !== 'chunk') throw new Error('Missing JavaScript bundle')
  const wasm = [...readFileSync(join(root, 'app/wasm/sfengine.wasm'))].join()
  const file = join(tmp, 'golden.js')
  writeFileSync(file, `globalThis.SF_WASM = new Uint8Array([${wasm}]);\n${chunk.code}`)
  const r = spawnSync(JSC, [file], { encoding: 'utf8' })
  process.stdout.write(r.stdout)
  process.stderr.write(r.stderr)
  process.exitCode = r.status === 0 && r.stdout.includes('[jsc] Passed') ? 0 : 1
} finally {
  rmSync(tmp, { recursive: true, force: true })
}
