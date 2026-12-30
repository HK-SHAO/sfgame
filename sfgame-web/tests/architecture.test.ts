// 依赖只能单向流动：每层只许引用右列各层。改这张表之前先想清楚，AGENTS.md「分层」同步
import { globSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { expect, test } from 'vite-plus/test'
import { findTextField } from '../scripts/vite-plugins/no-text-field.ts'

const MAY_USE: Record<string, readonly string[]> = {
  core: [],
  wasm: [],
  sim: ['core', 'wasm'],
  game: ['core', 'wasm', 'sim'],
  worker: ['core', 'wasm', 'sim', 'game'],
  render: ['core', 'sim', 'game', 'worker'],
  toy: ['core', 'game'],
  ui: ['core', 'sim', 'game', 'worker', 'render', 'toy'],
  dev: ['core', 'game', 'toy', 'ui'],
  app: ['core', 'sim', 'game', 'toy', 'ui', 'dev'],
}
const PACKAGES: Record<string, readonly string[]> = { three: ['render'], lit: ['ui', 'dev', 'app'] }

const files = globSync('app/**/*.ts').filter((f) => !f.endsWith('.d.ts'))
const layerOf = (f: string) => (f.split('/').length > 2 ? f.split('/')[1] : 'app')
const source = new Map(files.map((f) => [f, readFileSync(f, 'utf8')]))
const importsOf = (f: string) =>
  [...source.get(f)!.matchAll(/(?:from |import |import\(|new URL\()'([^']+)'/g)].map((m) => m[1].split('?')[0])
const local = (f: string) =>
  importsOf(f)
    .filter((s) => s.startsWith('.'))
    .map((s) => join(dirname(f), s))
    .filter((p) => source.has(p))

test('分层：依赖方向单一', () => {
  const bad = files.flatMap((f) =>
    local(f)
      .filter((d) => layerOf(d) !== layerOf(f) && !MAY_USE[layerOf(f)].includes(layerOf(d)))
      .map((d) => `${f} → ${d}`),
  )
  expect(bad).toEqual([])
})

test('分层：three 只在渲染层，lit 只在界面层', () => {
  const bad = files.flatMap((f) =>
    importsOf(f)
      .map((s) => s.split('/')[0])
      .filter((p) => PACKAGES[p] && !PACKAGES[p].includes(layerOf(f)))
      .map((p) => `${f} → ${p}`),
  )
  expect(bad).toEqual([])
})

test('分层：模拟与规则不碰浏览器界面', () => {
  const bad = files.filter(
    (f) => ['sim', 'game', 'wasm'].includes(layerOf(f)) && /\b(document|window|localStorage)\./.test(source.get(f)!),
  )
  expect(bad).toEqual([])
})

test('分层：没有循环依赖', () => {
  const done = new Set<string>()
  const cycles: string[] = []
  const visit = (f: string, path: string[]) => {
    if (path.includes(f)) return void cycles.push([...path.slice(path.indexOf(f)), f].join(' → '))
    if (done.has(f)) return
    for (const d of local(f)) visit(d, [...path, f])
    done.add(f)
  }
  files.forEach((f) => visit(f, []))
  expect(cycles).toEqual([])
})

test('Toy 合规：能认出各种文本输入，且源码里一处都没有', () => {
  for (const s of [
    '<input type="text">',
    '<textarea rows=3>',
    '<p contenteditable>',
    "document.createElement('input')",
    'const a=prompt("x")',
  ])
    expect(findTextField(s)).not.toBeNull()
  expect(findTextField('const input = 1; inputs.push(input); /^(?:script|style|textarea|title)$/i')).toBeNull()
  expect(files.filter((f) => findTextField(source.get(f)!))).toEqual([])
})
