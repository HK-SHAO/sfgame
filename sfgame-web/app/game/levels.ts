import { locale, localized } from '../core/locale.ts'
import { chaptersEn, levelsEn } from './level-copy.ts'
import { fnv1a } from '../core/seed.ts'
import { levelFromJson } from './level-format.ts'
import type { LvValue } from './state.ts'
import type { LevelDef, LevelJson, SourcePlacement, ThemeId } from './types.ts'

// 文件名即关卡 id；未列入篇章的文件不会出现在游戏里
const LEVEL_JSONS = import.meta.glob<LevelJson>(['../../levels/*.json', '!../../levels/level.schema.json'], {
  eager: true,
  import: 'default',
})

interface ChapterDef {
  name: string
  motto: string
  ids: readonly string[]
  // sources 是主页实景的装饰布源，不是解
  showcase: { id: string; sources: SourcePlacement[] }
}

const CHAPTER_DEFS: ChapterDef[] = [
  {
    name: '长风',
    motto: '冷热之间，初识风起',
    ids: ['luo-yu', 'fu-yao', 'chen-bi', 'chao-xi', 'hui-gui'],
    showcase: {
      id: 'luo-yu',
      sources: [
        { x: 24, y: 34, kind: 'hot' },
        { x: 47, y: 24, kind: 'cold' },
      ],
    },
  },
  {
    name: '焚风',
    motto: '热浪翻山，借焰而行',
    ids: ['ying-huo', 'bing-jiao', 'gu-feng', 'zhong-bai', 'fen-feng'],
    showcase: { id: 'ying-huo', sources: [{ x: 30, y: 30, kind: 'cold' }] },
  },
  {
    name: '烈风',
    motto: '霜原逆流，步步为营',
    ids: ['chu-shuang', 'bing-chuan', 'xue-dong', 'ni-lu', 'tian-qian'],
    showcase: { id: 'chu-shuang', sources: [{ x: 38, y: 22, kind: 'cold' }] },
  },
  {
    name: '罡风',
    motto: '夜空浮屿，长线远航',
    ids: ['zhui-xing', 'hui-yin', 'tian-ti', 'chuan-tang', 'gui-xu'],
    showcase: { id: 'zhui-xing', sources: [{ x: 58, y: 50, kind: 'hot' }] },
  },
  {
    name: '彩风',
    motto: '气球满天，撞出新路',
    ids: ['luo-ying', 'feng-ling', 'kou-men', 'yun-tan', 'man-tian'],
    showcase: { id: 'luo-ying', sources: [{ x: 56, y: 34, kind: 'hot' }] },
  },
  {
    name: '星风',
    motto: '环星而行，借力成弧',
    ids: ['xing-huan', 'dan-gong', 'gui-dao', 'shuang-xing', 'xing-hai'],
    showcase: {
      id: 'shuang-xing',
      sources: [
        { x: 45, y: 46, kind: 'hot' },
        { x: 74, y: 18, kind: 'cold' },
      ],
    },
  },
]

export interface Chapter {
  name: string
  motto: string
  theme: ThemeId
  levels: LevelDef[]
  showcase: { level: LevelDef; sources: SourcePlacement[] }
}

// 坏关卡只记入 LEVEL_ERRORS：模块加载期抛错会让整个应用白屏
export const LEVEL_ERRORS: string[] = []
export const LEVELS_BY_ID = new Map<string, LevelDef>()
for (const [path, j] of Object.entries(LEVEL_JSONS)) {
  try {
    if (path.split('/').pop() !== j.id + '.json' || LEVELS_BY_ID.has(j.id))
      throw new Error(localized('Invalid level ID — ', '关卡编号有误：') + path)
    const level = levelFromJson(j, true)
    const english = levelsEn[level.id]
    const text = () => (locale === 'en' && english ? english : j)
    LEVELS_BY_ID.set(level.id, {
      ...level,
      get name() {
        return text().name
      },
      get tagline() {
        return text().tagline
      },
      get hint() {
        return text().hint
      },
      get win() {
        return text().win
      },
    })
  } catch (e) {
    LEVEL_ERRORS.push(e instanceof Error ? e.message : String(e))
  }
}

const pick = (id: string) => LEVELS_BY_ID.get(id)

export const CHAPTERS: Chapter[] = CHAPTER_DEFS.flatMap((c) => {
  for (const id of c.ids) if (!pick(id)) LEVEL_ERRORS.push(localized('Missing level — ', '缺少关卡：') + id)
  const levels = c.ids.map(pick).filter((l): l is LevelDef => l !== undefined)
  const scene = pick(c.showcase.id) ?? levels[0]
  if (!scene) return []
  return [
    {
      get name() {
        return locale === 'en' ? chaptersEn[scene.theme][0] : c.name
      },
      get motto() {
        return locale === 'en' ? chaptersEn[scene.theme][1] : c.motto
      },
      theme: scene.theme,
      levels,
      showcase: { level: scene, sources: c.showcase.sources },
    },
  ]
})

export const LEVELS: LevelDef[] = CHAPTERS.flatMap((c) => c.levels)

export const BUILTIN_LEVEL_IDS: ReadonlySet<string> = new Set(LEVELS.map((l) => l.id))

// 自制关卡以内容哈希为键：同名不同内容互不串号
export function progressKey(lv: LvValue, dev = false): string | undefined {
  if (dev || lv === null) return undefined
  if ('id' in lv) return lv.id
  try {
    return fnv1a(JSON.stringify(JSON.parse(lv.json))).toString(36)
  } catch {
    return undefined
  }
}

export function levelSource(id: string): string | undefined {
  const l = LEVELS_BY_ID.get(id)
  return l ? JSON.stringify(l.json) : undefined
}

export function chapterOf(id: string): Chapter | undefined {
  return CHAPTERS.find((c) => c.levels.some((l) => l.id === id))
}

export function nextLevel(id: string): string | undefined {
  const idx = LEVELS.findIndex((l) => l.id === id)
  return idx >= 0 ? LEVELS[idx + 1]?.id : undefined
}

// 每篇首关恒开，其余须上一关或本关已通关
export function isUnlocked(id: string, completed: (id: string) => boolean): boolean {
  const levels = chapterOf(id)?.levels
  if (!levels) return false
  const i = levels.findIndex((l) => l.id === id)
  return i === 0 || completed(levels[i - 1].id) || completed(id)
}

// 单槽缓存使同一段内联文本始终得到同一个 LevelDef，按身份重建的界面不会误刷新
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

export function levelNo(id: string): number {
  const i = LEVELS.findIndex((l) => l.id === id)
  return i < 0 ? 0 : i + 1
}
