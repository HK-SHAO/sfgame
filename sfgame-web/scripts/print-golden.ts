// 只打印不写文件：新基线须人工确认后回填 tests/golden-core.ts
import { FLUID_SCENARIOS, runFluidGolden, runTracerGolden, TRACER_GOLDEN } from '../tests/golden-core.ts'
import { readFileSync } from 'node:fs'
import { initEngine } from '../app/wasm/engine.ts'

const boot = initEngine(readFileSync(new URL('../app/wasm/sfengine.wasm', import.meta.url)))
if (!boot.ok) {
  console.error(`WASM load failed — ${boot.error} — run node scripts/build-wasm.ts`)
  process.exit(1)
}

console.log('===== Fluid golden =====')
for (const [name, sc] of FLUID_SCENARIOS) {
  const got = runFluidGolden(sc)
  const same = JSON.stringify(got) === JSON.stringify(sc.golden)
  console.log(`${same ? '✓' : '✗ drift'} ${name}`)
  for (const k of ['u', 'v', 't', 'fx', 'probes'] as const) {
    console.log(`  ${k}: got=${got[k]}  want=${sc.golden[k]}${got[k] === sc.golden[k] ? '' : '  ←'}`)
  }
}

console.log('\n===== Tracer golden =====')
{
  const got = runTracerGolden()
  const flat: Record<string, string> = {
    'init.x': got.init.x,
    'init.y': got.init.y,
    'init.life': got.init.life,
    '240.x': got.after240.x,
    '240.y': got.after240.y,
    '240.life': got.after240.life,
    '240.maxLife': got.after240.maxLife,
    '240.trailX': got.after240.trailX,
    '240.trailY': got.after240.trailY,
    '240.trailT': got.after240.trailT,
    '240.trailN': got.after240.trailN,
    time: got.time,
  }
  const want: Record<string, string> = {
    'init.x': TRACER_GOLDEN.init.x,
    'init.y': TRACER_GOLDEN.init.y,
    'init.life': TRACER_GOLDEN.init.life,
    '240.x': TRACER_GOLDEN.after240.x,
    '240.y': TRACER_GOLDEN.after240.y,
    '240.life': TRACER_GOLDEN.after240.life,
    '240.maxLife': TRACER_GOLDEN.after240.maxLife,
    '240.trailX': TRACER_GOLDEN.after240.trailX,
    '240.trailY': TRACER_GOLDEN.after240.trailY,
    '240.trailT': TRACER_GOLDEN.after240.trailT,
    '240.trailN': TRACER_GOLDEN.after240.trailN,
    time: TRACER_GOLDEN.time,
  }
  for (const k of Object.keys(want)) {
    const same = flat[k] === want[k]
    console.log(`${same ? '✓' : '✗ drift'} ${k}: got=${flat[k]} want=${want[k]}`)
  }
}
