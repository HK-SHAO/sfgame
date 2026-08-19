import { expect, test } from 'vitest'
import { LEVELS } from '../app/game/levels.ts'
import {
  SCORE_MAX,
  SCORE_MIN,
  TOY_BOARDS,
  builtinTotals,
  eligibleScores,
  formatBoardScore,
  scoreToTime,
  timeToScore,
} from '../app/toy/rank.ts'

test('时间↔分数：厘秒取负双向往返，越界钳在平台量程内', () => {
  expect(timeToScore(12.34)).toBe(-1234)
  expect(scoreToTime(-1234)).toBeCloseTo(12.34)
  expect(timeToScore(0)).toBe(0)
  // 量程钳位：分数越高越靠前 → 耗时越长分数越低，下限不穿
  expect(timeToScore(1e7)).toBe(SCORE_MIN)
  expect(timeToScore(-1e7)).toBe(SCORE_MAX)
  expect(SCORE_MIN).toBe(-16777216)
  expect(SCORE_MAX).toBe(16777215)
})

test('榜位定义钉死：3 榜位 1/2/3，进度榜在先', () => {
  expect(TOY_BOARDS.map((b) => b.board)).toEqual([1, 2, 3])
  expect(TOY_BOARDS[0].key).toBe('progress')
  expect(TOY_BOARDS[1].levelCount).toBe(10)
  expect(TOY_BOARDS[2].levelCount).toBe(20)
})

test('榜位区段：进度榜随关卡集同步；速通榜区段冻结在历史口径（平台只存最高分，扩段会压死新玩家）', () => {
  expect(TOY_BOARDS[0].levelCount).toBe(LEVELS.length)
  // 冻结值即线上历史上报口径，改动 = 破坏存量数据可比性，须慎重（加关只进进度榜）
  expect(TOY_BOARDS[1].levelCount).toBe(10)
  expect(TOY_BOARDS[2].levelCount).toBe(20)
})

test('够格判定：零通关不报；部分通关只报进度榜；半程/全程需区段全通', () => {
  const n = LEVELS.length
  expect(n).toBe(25)

  expect(eligibleScores(Array(n).fill(undefined))).toEqual([])

  const partial = Array(n).fill(undefined)
  partial[0] = 10
  partial[3] = 20
  expect(eligibleScores(partial)).toEqual([{ board: 1, score: 2 }])

  const half = Array(n).fill(undefined)
  for (let i = 0; i < 10; i++) half[i] = 5
  expect(eligibleScores(half)).toEqual([
    { board: 1, score: 10 },
    { board: 2, score: timeToScore(50) },
  ])

  const full = Array(n).fill(5)
  expect(eligibleScores(full)).toEqual([
    { board: 1, score: 25 },
    { board: 2, score: timeToScore(50) },
    { board: 3, score: timeToScore(100) },
  ])
})

test('builtinTotals：按内置关卡序映射最佳总耗时，缺省 = 未通关', () => {
  const totals = builtinTotals(() => 42)
  expect(totals.length).toBe(25)
  expect(totals.every((t) => t === 42)).toBe(true)
  expect(builtinTotals(() => undefined).every((t) => t === undefined)).toBe(true)
})

test('榜面格式化：进度榜按关数、速通榜按耗时', () => {
  expect(formatBoardScore('progress', 7)).toBe('7 / 25 关')
  expect(formatBoardScore('half', timeToScore(123.4))).toBe('123.4s')
  expect(formatBoardScore('full', timeToScore(12.3))).toBe('12.3s')
})
