export const SOURCE_PENALTY = 4

// 贴地滑行是慢的伪装：物理时间照走，罚时同步涨
const GROUND_PENALTY_RATE = 1

export const GROUNDED_ALT = 1

export function penaltySeconds(sources: number): number {
  return sources * SOURCE_PENALTY
}

export function totalPenaltySeconds(sources: number, groundedSeconds: number): number {
  return sources * SOURCE_PENALTY + groundedSeconds * GROUND_PENALTY_RATE
}

export function formatTime(seconds: number): string {
  return `${seconds.toFixed(1)}s`
}

export function formatPenalty(seconds: number): string {
  return seconds > 0 ? `+${seconds.toFixed(1)}s` : '无'
}
