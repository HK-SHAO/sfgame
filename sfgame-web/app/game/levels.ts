import { fnv1a } from './seed.ts'
import { levelFromJson } from './level-format.ts'
import type { LvValue } from './state.ts'
import type { LevelDef, LevelJson } from './types.ts'
// 关卡 JSON 直接 import（tsconfig resolveJsonModule）：无需 ?raw 字符串再 parse，随文件变更触发 HMR
import level1 from '../../levels/level-1.json'
import level2 from '../../levels/level-2.json'
import level3 from '../../levels/level-3.json'
import level4 from '../../levels/level-4.json'
import level5 from '../../levels/level-5.json'
import level6 from '../../levels/level-6.json'
import level7 from '../../levels/level-7.json'
import level8 from '../../levels/level-8.json'
import level9 from '../../levels/level-9.json'
import level10 from '../../levels/level-10.json'
import level11 from '../../levels/level-11.json'
import level12 from '../../levels/level-12.json'
import level13 from '../../levels/level-13.json'
import level14 from '../../levels/level-14.json'
import level15 from '../../levels/level-15.json'
import level16 from '../../levels/level-16.json'
import level17 from '../../levels/level-17.json'
import level18 from '../../levels/level-18.json'
import level19 from '../../levels/level-19.json'
import level20 from '../../levels/level-20.json'
import level21 from '../../levels/level-21.json'
import level22 from '../../levels/level-22.json'
import level23 from '../../levels/level-23.json'
import level24 from '../../levels/level-24.json'
import level25 from '../../levels/level-25.json'

const LEVEL_JSONS = [
  level1, level2, level3, level4, level5, level6, level7, level8, level9, level10,
  level11, level12, level13, level14, level15, level16, level17, level18, level19, level20,
  level21, level22, level23, level24, level25,
]

// 关卡图（主页选项卡 + 解锁/导航的单一事实来源）：JSON 不声明归属，组内顺序 = ids 数组顺序
export interface LevelGroup {
  name: string
  ids: readonly string[]
}

export const LEVEL_GROUPS: LevelGroup[] = [
  { name: '长风', ids: ['luo-yu', 'fu-yao', 'xin-feng', 'chao-xi', 'hui-gui'] },
  { name: '焚风', ids: ['ying-huo', 'bing-jiao', 'gu-feng', 'zhong-bai', 'fen-feng'] },
  // 第三组：既有图调参的硬核重编（环境温度原子主登场），组内按难度升序
  { name: '烈风', ids: ['chu-shuang', 'ni-lu', 'ji-bai', 'zhuo-yuan', 'tian-qian'] },
  // 第四组：SDF 真原语新地形（浮石/隧道/石柱/深槽/拱窗），大地图高难长线
  { name: '罡风', ids: ['zhui-xing', 'hui-yin', 'tian-ti', 'chuan-tang', 'gui-xu'] },
  // 第五组：气球机制篇（锚定障碍/风摆信标/gate 揭示/借力弹推），轻量克制
  { name: '彩风', ids: ['luo-ying', 'feng-ling', 'kou-men', 'yun-tan', 'man-tian'] },
]

// 逐关容错加载：坏关卡只进 LEVEL_ERRORS 清单，绝不抛错——模块加载抛错会让整个 bundle 求值失败 → 应用白屏
export const LEVEL_ERRORS: string[] = []
export const LEVELS_BY_ID = new Map<string, LevelDef>()
for (const j of LEVEL_JSONS) {
  try {
    // 直接 import 已含 $schema 等原字段：levelFromJson(validated=true) 跳过重复校验（启动路径省一半校验开销）
    const level = levelFromJson(j as LevelJson, true)
    LEVELS_BY_ID.set(level.id, level)
  } catch (e) {
    LEVEL_ERRORS.push(e instanceof Error ? e.message : String(e))
  }
}

// 按图序展开（缺关卡跳过）：与解锁/导航顺序一致
export const LEVELS: LevelDef[] = LEVEL_GROUPS.flatMap((g) =>
  g.ids.map((id) => LEVELS_BY_ID.get(id)).filter((l): l is LevelDef => l !== undefined),
)

// 内置关卡 id 集：progress trimInline / cloud 同步据此区分内置（id 键）vs 内联 DIY（hash 键）
export const BUILTIN_LEVEL_IDS: ReadonlySet<string> = new Set(LEVELS.map((l) => l.id))

// 关卡进度键（统一入口）：内置关卡 = id（任何改动进度都不丢）；内联 DIY = 内容全字段 hash
//（DIY 同 id 不同内容互不串号；content hash 语义，DIY 本机实验）。
export function progressKey(lv: LvValue): string | undefined {
  if (lv === null) return undefined
  if ('id' in lv) return lv.id
  try {
    return fnv1a(JSON.stringify(JSON.parse(lv.json))).toString(36)
  } catch {
    return undefined
  }
}

// 关卡原文（dev 编辑器回显）：直接 import 后无原文文本，从解析对象重建（丢失源缩进/键序，仅编辑回显用）
export function levelSource(id: string): string | undefined {
  const l = LEVELS_BY_ID.get(id)
  return l ? JSON.stringify(l.json) : undefined
}

function groupOf(id: string): LevelGroup | undefined {
  return LEVEL_GROUPS.find((g) => g.ids.includes(id))
}

// 下一关：组内顺延，组尾跨入下一组首关，最后一关无下一关
export function nextLevel(id: string): string | undefined {
  const idx = LEVELS.findIndex((l) => l.id === id)
  return idx >= 0 ? LEVELS[idx + 1]?.id : undefined
}

// 解锁语义：每组第一关初始解锁，其余 = 上一关或本关已有过关记录；跨组独立
export function isUnlocked(id: string, completed: (id: string) => boolean): boolean {
  const g = groupOf(id)
  if (!g) return false
  const i = g.ids.indexOf(id)
  if (i <= 0) return i === 0
  return completed(g.ids[i - 1]) || completed(id)
}

// lv 双形态解析：{ id } = 内置关卡；{ json } = URL 内联 JSON（解析失败视为无效，外部输入须完整校验）。
// {json} 单槽缓存：同文本重复派生（dev 确认/屏幕往返/popstate 重同步）免重复全量校验+全域烘焙，
// 且返回同一 LevelDef 身份——keyed(activeLevel) 不误重建（LevelDef 全链路不可变，共享安全）
let inlineJsonCache: string | undefined
let inlineLevelCache: LevelDef | undefined
export function resolveLevel(lv: LvValue): LevelDef | undefined {
  if (lv === null) return undefined
  if ('id' in lv) return LEVELS_BY_ID.get(lv.id)
  if (lv.json === inlineJsonCache) return inlineLevelCache
  try {
    const level = levelFromJson(JSON.parse(lv.json) as LevelJson)
    inlineJsonCache = lv.json
    inlineLevelCache = level
    return level
  } catch {
    return undefined
  }
}

// 内置关卡 1 基序号（非内置/DIY = 0）：标题屏与状态条共用同源编号
export function levelNo(id: string): number {
  const i = LEVELS.findIndex((l) => l.id === id)
  return i < 0 ? 0 : i + 1
}
