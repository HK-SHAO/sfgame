import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { initEngine } from '../app/wasm/engine.ts'

const wasmPath = fileURLToPath(new URL('../app/wasm/sfengine.wasm', import.meta.url))
const boot = initEngine(readFileSync(wasmPath))
if (!boot.ok) throw new Error(`WASM 引擎加载失败：${boot.error}（先 node scripts/build-wasm.ts）`)
