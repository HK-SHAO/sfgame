// 流场混沌：任何舍入漂移都会让已录成绩无法复现，必须响亮失败
import { expect, test } from 'vite-plus/test'
import { FLUID_SCENARIOS, runFluidGolden, runTracerGolden, TRACER_GOLDEN } from './golden-core.ts'

for (const [name, sc] of FLUID_SCENARIOS) {
  test(`流体 golden：${name}`, () => {
    expect(runFluidGolden(sc), name).toEqual(sc.golden)
  })
}

test('示踪粒子 golden：同种子全状态演化', () => {
  expect(runTracerGolden()).toEqual(TRACER_GOLDEN)
})
