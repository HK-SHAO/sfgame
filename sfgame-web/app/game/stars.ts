export const STAR = { clear: 1, pace: 2, feathers: 4 } as const
export const ALL_STARS = 7

export interface RunResult {
  total: number
  feathers: number
}

// 关卡未设的条件（自制关卡缺 par / 光羽）视为达成，满星恒为三颗
export function starsFor(run: RunResult, level: { par?: number; feathers: readonly unknown[] }): number {
  let s: number = STAR.clear
  if (level.par === undefined || run.total <= level.par) s |= STAR.pace
  if (run.feathers >= level.feathers.length) s |= STAR.feathers
  return s
}

export function countStars(mask: number): number {
  return (mask & 1) + ((mask >> 1) & 1) + ((mask >> 2) & 1)
}
