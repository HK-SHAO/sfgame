// node scripts/build-wasm.ts [--force]：产物比 moon/ 新时跳过。
// 过期一律先 clean：增量链接对 moon.pkg 的变更可能失活

import { cpSync, existsSync, readdirSync, rmSync, statSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'

const root = process.cwd()
const moonDir = join(root, 'moon')
const engineOut = join(root, 'app/wasm/sfengine.wasm')
const engineArtifact = join(moonDir, '_build/wasm/release/build/sfengine.wasm')

function latestSrcMtime(): number | null {
  let latest = 0
  for (const name of readdirSync(moonDir, { recursive: true })) {
    const s = String(name)
    if (s.startsWith('_build')) continue
    if (s.endsWith('.mbt') || s.endsWith('moon.pkg') || s.endsWith('moon.mod')) {
      latest = Math.max(latest, statSync(join(moonDir, s)).mtimeMs)
    }
  }
  return latest || null
}

export function wasmStale(): boolean {
  if (!existsSync(engineOut)) return true
  const latest = latestSrcMtime()
  if (latest === null) return true
  return latest > statSync(engineOut).mtimeMs
}

export async function compileWasm(opts: { force?: boolean } = {}): Promise<boolean> {
  if (!opts.force && !wasmStale()) {
    console.log('[moon] WASM is up to date')
    return true
  }
  const t0 = performance.now()
  rmSync(join(moonDir, '_build'), { recursive: true, force: true })
  const r = spawnSync('moon', ['build', '--release', '--target', 'wasm'], { cwd: moonDir })
  if (r.error) {
    console.error('[moon] Install MoonBit and add moon to PATH')
    return false
  }
  if (r.status !== 0) {
    const ms = (performance.now() - t0).toFixed(0)
    console.error(`[moon] WASM build failed, keeping previous output — ${ms}ms`)
    if (r.stderr) process.stderr.write(r.stderr)
    return false
  }
  cpSync(engineArtifact, engineOut)
  console.log(`[moon] Built WASM in ${(performance.now() - t0).toFixed(0)}ms`)
  return true
}

if (import.meta.main) {
  const ok = await compileWasm({ force: process.argv.includes('--force') })
  process.exit(ok ? 0 : 1)
}
