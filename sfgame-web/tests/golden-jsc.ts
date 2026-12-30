import { initEngine } from '../app/wasm/engine.ts'
import { FLUID_SCENARIOS, runFluidGolden, runTracerGolden, TRACER_GOLDEN } from './golden-core.ts'

declare const print: (line: string) => void
declare const SF_WASM: Uint8Array<ArrayBuffer>

const boot = initEngine(SF_WASM)
if (!boot.ok) throw new Error(boot.error)

const drift: string[] = []
const same = (name: string, got: unknown, want: unknown) => {
  if (JSON.stringify(got) !== JSON.stringify(want))
    drift.push(`${name}\n  actual ${JSON.stringify(got)}\n  expected ${JSON.stringify(want)}`)
}
for (const [name, sc] of FLUID_SCENARIOS) same(name, runFluidGolden(sc), sc.golden)
same('tracers', runTracerGolden(), TRACER_GOLDEN)
if (drift.length > 0) throw new Error(`JSC and V8 golden mismatch\n${drift.join('\n')}`)
print(`[jsc] Passed ${[...FLUID_SCENARIOS].length + 1} golden checks`)
