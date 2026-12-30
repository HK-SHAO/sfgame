import { LEVELS } from '../game/levels.ts'
import { formatTime } from '../game/timer.ts'

// 平台只有 3 个榜位且只留历史最高分：速通榜上报负耗时。
// 区段冻结为 1–10 与 1–20 关，扩段会让旧的少关总和永远压住新玩家

export interface ToyBoardDef {
  board: 1 | 2 | 3
  key: 'progress' | 'half' | 'full'
  name: string
  desc: string
  levelCount: number
}

export const TOY_BOARDS: readonly ToyBoardDef[] = [
  { board: 1, key: 'progress', name: '进度', desc: `内置 ${LEVELS.length} 关通关数`, levelCount: LEVELS.length },
  { board: 2, key: 'half', name: '半程', desc: '第 1–10 关最佳总耗时', levelCount: 10 },
  { board: 3, key: 'full', name: '全程', desc: '第 1–20 关最佳总耗时', levelCount: 20 },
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

export function eligibleScores(totals: BestTotals): Array<{ board: number; score: number }> {
  const out: Array<{ board: number; score: number }> = []
  const completed = totals.reduce<number>((n, t) => (t === undefined ? n : n + 1), 0)
  if (completed > 0) out.push({ board: 1, score: completed })
  for (const def of TOY_BOARDS) {
    if (def.key === 'progress') continue
    const part = totals.slice(0, def.levelCount)
    if (part.some((t) => t === undefined)) continue
    const sum = part.reduce<number>((s, t) => s + (t ?? 0), 0)
    out.push({ board: def.board, score: timeToScore(sum) })
  }
  return out
}

export function formatBoardScore(key: ToyBoardDef['key'], score: number): string {
  if (key === 'progress') return `${score} / ${TOY_BOARDS[0].levelCount} 关`
  return formatTime(scoreToTime(score))
}
