import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { initEngine } from '../app/wasm/engine.ts'

// Node 自带的 localStorage 未配置文件时一碰就告警；测试按“没有存储”运行
Object.defineProperty(globalThis, 'localStorage', { value: undefined, configurable: true })

const wasmPath = fileURLToPath(new URL('../app/wasm/sfengine.wasm', import.meta.url))
const boot = initEngine(readFileSync(wasmPath))
if (!boot.ok) throw new Error(`WASM 引擎加载失败：${boot.error}（先 node scripts/build-wasm.ts）`)
