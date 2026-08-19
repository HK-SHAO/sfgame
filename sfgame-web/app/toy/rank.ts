import { LEVELS, levelHash } from '../game/levels.ts'
import { formatTime } from '../game/timer.ts'

// Toy 排行榜榜位设计：平台固定只有 3 个榜位，按「进度 + 两段速通」分配。
// 分数越高越靠前、服务端只留历史最高 → 进度榜天然单调；速通榜上报耗时取负，
// 「历史最高分」即「历史最快」，更低（更慢）的成绩不会覆盖。
// 速通榜区段冻结在历史口径（1–10 / 1–20）：平台只存标量最高分，区段若随加关扩张，
// 旧成绩的少关总和会永远压住新玩家多关总和——加关只扩展进度榜（单调不破坏旧数据）。

export interface ToyBoardDef {
  board: 1 | 2 | 3
  key: 'progress' | 'half' | 'full'
  name: string
  desc: string
  levelCount: number
}

export const TOY_BOARDS: readonly ToyBoardDef[] = [
  { board: 1, key: 'progress', name: '进度', desc: '内置 25 关通关数', levelCount: 25 },
  { board: 2, key: 'half', name: '半程', desc: '第 1–10 关最佳总耗时', levelCount: 10 },
  { board: 3, key: 'full', name: '全程', desc: '第 1–20 关最佳总耗时', levelCount: 20 },
]

// 平台分数取值钉死整数 ±16777215；越界本地抛错，这里先钳
export const SCORE_MIN = -16777216
export const SCORE_MAX = 16777215

// 时间 → 分数：厘秒（0.01s）取负。全通关小时级总量也就几十万厘秒，量程余量两个数量级
// `|| 0` 归一化 -0（零耗时成绩），避免平台分数出现符号位歧义
export function timeToScore(totalSeconds: number): number {
  return Math.max(SCORE_MIN, Math.min(SCORE_MAX, -Math.round(totalSeconds * 100))) || 0
}

export function scoreToTime(score: number): number {
  return -score / 100
}

// 逐关最佳总耗时（内置关卡图序，与解锁/导航顺序一致）；缺省 = 未通关
export type BestTotals = ReadonlyArray<number | undefined>

export function builtinTotals(bestTotal: (hash: string) => number | undefined): BestTotals {
  return LEVELS.map((l) => {
    const h = levelHash({ id: l.id })
    return h === undefined ? undefined : bestTotal(h)
  })
}

// 只上报够格的榜：进度榜有 1 关即报；速通榜对应区段全通才报（半程总和没有竞速意义）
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
