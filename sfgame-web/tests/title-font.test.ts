import { readFileSync } from 'node:fs'
import { expect, it } from 'vite-plus/test'
import { titleGlyphs } from '../scripts/title-glyphs.ts'

it('标题字体覆盖全部关卡名与标题（缺字请跑 pnpm font）', () => {
  const have = new Set(readFileSync(new URL('../assets/title.glyphs.txt', import.meta.url), 'utf8'))
  expect(Array.from(titleGlyphs()).filter((c) => !have.has(c))).toEqual([])
})
