import { locale } from '../core/locale.ts'

export const SOURCE_PENALTY = 4

// 贴地滑行是慢的伪装：物理时间照走，罚时同步涨
export const GROUND_PENALTY_RATE = 1

export const GROUNDED_ALT = 1

export function penaltySeconds(sources: number): number {
  return sources * SOURCE_PENALTY
}

export function totalPenaltySeconds(sources: number, groundedSeconds: number): number {
  return sources * SOURCE_PENALTY + groundedSeconds * GROUND_PENALTY_RATE
}

export function formatTime(seconds: number): string {
  const tenths = Math.round(seconds * 10)
  if (tenths < 600) return `${(tenths / 10).toFixed(1)} ${locale === 'en' ? 's' : '秒'}`
  return `${Math.floor(tenths / 600)}:${((tenths % 600) / 10).toFixed(1).padStart(4, '0')}`
}
