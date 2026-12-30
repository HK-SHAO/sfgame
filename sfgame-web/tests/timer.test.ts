import { expect, test } from 'vite-plus/test'
import { SOURCE_PENALTY, formatTime, penaltySeconds } from '../app/game/timer.ts'

test('罚时按场上源数线性计费；用时保留 1 位小数，满一分钟写成 分:秒', () => {
  expect(SOURCE_PENALTY).toBe(4)
  expect(penaltySeconds(0)).toBe(0)
  expect(penaltySeconds(3)).toBe(12)
  expect(formatTime(0)).toBe('0.0 秒')
  expect(formatTime(30.34)).toBe('30.3 秒')
  expect(formatTime(59.96)).toBe('1:00.0')
  expect(formatTime(492.34)).toBe('8:12.3')
})
