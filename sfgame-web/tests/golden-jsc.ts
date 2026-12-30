import { initEngine } from '../app/wasm/engine.ts'
import { FLUID_SCENARIOS, runFluidGolden, runTracerGolden, TRACER_GOLDEN } from './golden-core.ts'

declare const print: (line: string) => void
declare const SF_WASM: Uint8Array<ArrayBuffer>

const boot = initEngine(SF_WASM)
if (!boot.ok) throw new Error(boot.error)

const drift: string[] = []
const same = (name: string, got: unknown, want: unknown) => {
  if (JSON.stringify(got) !== JSON.stringify(want))
    drift.push(`${name}\n  得到 ${JSON.stringify(got)}\n  期望 ${JSON.stringify(want)}`)
}
for (const [name, sc] of FLUID_SCENARIOS) same(name, runFluidGolden(sc), sc.golden)
same('示踪', runTracerGolden(), TRACER_GOLDEN)
if (drift.length > 0) throw new Error(`JSC 与 V8 基线漂移：\n${drift.join('\n')}`)
print(`[jsc] 通过 ${[...FLUID_SCENARIOS].length + 1} 项 golden`)
