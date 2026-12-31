import { locale } from '../core/locale.ts'
import { LEVELS, LEVEL_ERRORS } from '../game/levels.ts'
import { formatTime } from '../game/timer.ts'

// 平台只留历史最高分，速通榜上报负耗时。
// 区段冻结为 1–10 与 1–20 关，扩段会让旧的少关总和永远压住新玩家

export interface ToyBoardDef {
  board: 1 | 2 | 3 | 4
  key: 'progress' | 'half' | 'full' | 'stars'
  name: string
  desc: string
  levelCount: number
}

export const TOY_BOARDS: readonly ToyBoardDef[] = [
  {
    board: 1,
    key: 'progress',
    get name() {
      return locale === 'en' ? 'Cleared' : '过关数'
    },
    get desc() {
      return locale === 'en' ? 'Clear more levels to move up the board.' : '通过的关卡越多越靠前'
    },
    levelCount: LEVELS.length,
  },
  {
    board: 2,
    key: 'half',
    get name() {
      return locale === 'en' ? 'First 10' : '前 10 关'
    },
    get desc() {
      return locale === 'en'
        ? 'Lowest combined time for the first 10 levels wins.'
        : '前 10 关的最好成绩加起来，越短越靠前'
    },
    levelCount: 10,
  },
  {
    board: 3,
    key: 'full',
    get name() {
      return locale === 'en' ? 'First 20' : '前 20 关'
    },
    get desc() {
      return locale === 'en'
        ? 'Lowest combined time for the first 20 levels wins.'
        : '前 20 关的最好成绩加起来，越短越靠前'
    },
    levelCount: 20,
  },
  {
    board: 4,
    key: 'stars',
    get name() {
      return locale === 'en' ? 'Stars' : '星星'
    },
    get desc() {
      return locale === 'en' ? 'Stars from different flights count together.' : '每关最多三颗星，可以分次拿。'
    },
    levelCount: LEVELS.length,
  },
]

// 平台分数取值钉死整数 ±16777215；越界本地抛错，这里先钳
export const SCORE_MIN = -16777216
export const SCORE_MAX = 16777215

// `|| 0` 消去 -0
export function timeToScore(totalSeconds: number): number {
  return Math.max(SCORE_MIN, Math.min(SCORE_MAX, -Math.round(totalSeconds * 100))) || 0
}

export function scoreToTime(score: number): number {
  return -score / 100
}

export type BestTotals = ReadonlyArray<number | undefined>

export function builtinTotals(bestTotal: (id: string) => number | undefined): BestTotals {
  return LEVELS.map((l) => bestTotal(l.id))
}

export function eligibleScores(totals: BestTotals, stars = 0): Array<{ board: number; score: number }> {
  const out: Array<{ board: number; score: number }> = []
  const valid = (t: number | undefined) => t !== undefined && Number.isFinite(t) && t >= 0
  const completed = totals.filter(valid).length
  if (completed > 0) out.push({ board: 1, score: completed })
  for (const def of TOY_BOARDS) {
    if (def.key === 'progress' || def.key === 'stars' || LEVEL_ERRORS.length) continue
    const part = totals.slice(0, def.levelCount)
    if (part.length !== def.levelCount || !Array.from(part).every(valid)) continue
    const sum = part.reduce<number>((s, t) => s + (t ?? 0), 0)
    out.push({ board: def.board, score: timeToScore(sum) })
  }
  if (Number.isInteger(stars) && stars >= completed && stars <= completed * 3 && completed > 0)
    out.push({ board: 4, score: stars })
  return out
}

export function formatBoardScore(key: ToyBoardDef['key'], score: number): string {
  if (key === 'stars') return locale === 'en' ? `${score} ${score === 1 ? 'star' : 'stars'}` : `${score} 颗星`
  if (key === 'progress') return locale === 'en' ? `${score} ${score === 1 ? 'level' : 'levels'}` : `${score} 关`
  return formatTime(scoreToTime(score))
}
