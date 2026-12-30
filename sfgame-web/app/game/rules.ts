import type { FanDef } from './types.ts'

// 点击移除的判定半径：模拟与主线程共用同一判定
export const SOURCE_HIT_RADIUS = 3

export function fanDirection(f: FanDef, t: number): number {
  if (f.swing === undefined || f.period === undefined || f.swing <= 0) return f.dir
  return f.dir + f.swing * Math.sin((Math.PI * 2 * t) / f.period)
}
