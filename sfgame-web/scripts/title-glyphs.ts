import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const LEVELS = join(import.meta.dirname, '../levels')
// 界面里用标题字体的固定文字；新增后重跑 pnpm font
const HEADINGS =
  '长风焚风烈风罡风彩风星风关于排行榜开发者页面存储管理关卡码分享本关怎么玩还没解锁烧风搬家啦此设备无法运行游戏启动失败'

export function titleGlyphs(): string {
  const names = readdirSync(LEVELS).flatMap((f) => {
    const j = JSON.parse(readFileSync(join(LEVELS, f), 'utf8')) as { name?: string; win?: { title?: string } }
    return [j.name ?? '', j.win?.title ?? '']
  })
  const ascii = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i))
  return Array.from(new Set([...ascii, ...Array.from(`·「」，。：${HEADINGS}${names.join('')}`)]))
    .toSorted()
    .join('')
}
