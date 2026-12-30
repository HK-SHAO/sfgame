// 标题字体子集。只在标题新增用字时重跑：
//   pnpm font <思源宋体 Bold 的 ttf>（npm 包 @expo-google-fonts/noto-serif-sc 内含，119 MB，故不列为依赖）
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import subsetFont from 'subset-font'
import { titleGlyphs } from './title-glyphs.ts'

const [file] = process.argv.slice(2)
if (!file) throw new Error('Usage: pnpm font <NotoSerifSC_700Bold.ttf>')
const assets = join(import.meta.dirname, '../assets')
const glyphs = titleGlyphs()
const out = await subsetFont(readFileSync(file), glyphs, { targetFormat: 'woff2' })
writeFileSync(join(assets, 'title.woff2'), out)
writeFileSync(join(assets, 'title.glyphs.txt'), glyphs)
console.log(`assets/title.woff2 — ${Array.from(glyphs).length} glyphs, ${(out.length / 1024).toFixed(1)} KB`)
