import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import type { EngineHandle } from '../app/wasm/engine.ts'

type Kernel = EngineHandle['ex']
function load(path: string | URL) {
  const module = new WebAssembly.Module(readFileSync(path))
  return new WebAssembly.Instance(module).exports as unknown as Kernel
}

function setup(e: Kernel, width: number, height: number) {
  assert.equal(e.init(width, height, 1, 8, 9, 4.2, 0.97, 0.99, 12, 8), 0)
  const n = width * height
  const mask = new Uint8Array(e.memory.buffer, e.solidBuf(), n)
  for (let i = 0; i < n; i++) mask[i] = Number(Math.floor(i / width) > height * 0.8 + 5 * Math.sin((i % width) * 0.08))
  e.rebuildSolid()
  e.setAmbient(1.5, -0.02, 0.02)
  return [e.fieldU(), e.fieldV(), e.fieldT()].map((offset) => Buffer.from(e.memory.buffer, offset, n * 4))
}

function step(e: Kernel) {
  e.addHeat(30, 20, 10 / 60)
  e.addHeat(45, 19, -0.11)
  e.addForce(18, 21, 0.5, 0.2, 0.15, 4)
  e.step(1 / 60)
}

const baseline = process.argv[2]
if (!baseline) throw new Error('Usage: node scripts/compare-kernels.ts baseline.wasm')
const engines = [load(baseline), load(new URL('../app/wasm/sfengine.wasm', import.meta.url))]
for (const [width, height] of [
  [96, 66],
  [127, 80],
  [256, 160],
  [73, 53],
]) {
  const [a, b] = engines.map((e) => setup(e, width, height))
  for (let i = 1; i <= 220; i++) {
    for (const e of engines) step(e)
    for (const [j, field] of ['u', 'v', 't'].entries()) {
      assert(a[j].equals(b[j]), `${width}×${height}, step ${i}, field ${field} differs`)
    }
  }
  // 轮换顺序以降低预热及温控带来的偏差，计时不包含场比较。
  const samples: number[][] = [[], []]
  for (let round = 0; round < 9; round++) {
    for (const k of round % 2 === 0 ? [0, 1] : [1, 0]) {
      const start = performance.now()
      for (let i = 0; i < 90; i++) step(engines[k])
      samples[k].push((performance.now() - start) / 90)
    }
  }
  const [oldMs, newMs] = samples.map((list) => list.sort((x, y) => x - y)[Math.floor(list.length / 2)])
  console.log(
    `${width}×${height} · 220 exact steps · median ${oldMs.toFixed(3)} → ${newMs.toFixed(3)} ms/step (${(100 * (newMs / oldMs - 1)).toFixed(1)}%)`,
  )
}
