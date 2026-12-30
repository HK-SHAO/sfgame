// 地形表达式决定碰撞与掩码。确定性算术逐位钉死，三角与指数用容差
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vite-plus/test'
import { bakeSdf, compileSdf, SdfError } from '../app/game/sdf.ts'

interface Golden {
  grid: [number, number][]
  cases: { expr: string; values: number[]; approx?: boolean; near?: [number, number][]; nearValues?: number[] }[]
}

const golden = JSON.parse(readFileSync(fileURLToPath(new URL('./sdf-golden.json', import.meta.url)), 'utf8')) as Golden

test('SDF golden 基线：确定性算术逐位一致 + trig/exp 容差一致', () => {
  for (const c of golden.cases) {
    const f = compileSdf(c.expr)
    golden.grid.forEach(([x, y], i) => {
      const got = f(x, y)
      if (c.approx) expect(got, `${c.expr} @(${x},${y})`).toBeCloseTo(c.values[i], 12)
      else expect(got, `${c.expr} @(${x},${y})`).toBe(c.values[i])
    })
    ;(c.near ?? []).forEach(([x, y], i) => {
      const got = f(x, y)
      const want = c.nearValues![i]
      if (c.approx) expect(got, `${c.expr} near@(${x},${y})`).toBeCloseTo(want, 12)
      else expect(got, `${c.expr} near@(${x},${y})`).toBe(want)
    })
  }
})

test('SDF 错误消息经门面包装为 SdfError 且正文保留', () => {
  expect(() => compileSdf('x ^ 2')).toThrow(SdfError)
  expect(() => compileSdf('foo(x)')).toThrow(SdfError)
  expect(() => compileSdf('circle(0, 0, -1)')(1, 1)).toThrowError('circle 半径必须 > 0')
  expect(() => compileSdf('bump(0, 0, 1)')(0, 0)).toThrowError('bump 半宽 w 必须 > 0')
})

test('reject inherited function names and finite doubles that overflow a float field', () => {
  expect(() => compileSdf('constructor()')).toThrow()
  expect(() => bakeSdf('1e40', 1, 1, 0, 1)).toThrow()
})
