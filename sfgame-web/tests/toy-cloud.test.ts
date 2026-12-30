import { expect, test } from 'vite-plus/test'
import { BUILTIN_LEVEL_IDS } from '../app/game/levels.ts'
import type { ScoreEntry } from '../app/game/progress.ts'
import {
  CLOUD_PROGRESS_KEY,
  CLOUD_VALUE_MAX,
  parseCloudProgress,
  parseUnlocks,
  restorePrecision,
  serializeCloudProgress,
  serializeUnlocks,
  UNLOCKS_CLOUD_KEY,
} from '../app/toy/cloud.ts'

const ids = [...BUILTIN_LEVEL_IDS]
const entry = (time: number, extra: number, stars = 7): ScoreEntry => ({
  time,
  extra,
  stars,
  total: time + extra,
  at: 1,
})

test('键名符合平台约束', () => {
  for (const k of [CLOUD_PROGRESS_KEY, UNLOCKS_CLOUD_KEY]) expect(k).toMatch(/^[a-zA-Z0-9_-]{1,128}$/)
})

test('往返还原，自制关卡不上云，满载不超单值上限', () => {
  const snap: Record<string, ScoreEntry> = { 'my-diy': entry(1, 0) }
  for (const id of ids) snap[id] = entry(123.46, 100.12)
  const raw = serializeCloudProgress(snap, BUILTIN_LEVEL_IDS)
  expect(new TextEncoder().encode(raw).length).toBeLessThan(CLOUD_VALUE_MAX)
  const back = parseCloudProgress(raw, BUILTIN_LEVEL_IDS)!
  expect(Object.keys(back)).toEqual(ids)
  expect(back[ids[0]]).toEqual({ time: 123.5, extra: 100.1, stars: 7 })
})

test('空串 = 空档；任一条目损坏则整体拒绝；下架关卡忽略', () => {
  expect(parseCloudProgress('', BUILTIN_LEVEL_IDS)).toEqual({})
  for (const bad of ['luo-yu:1:2', 'luo-yu:x:0:1', 'luo-yu:-1:0:1', 'luo-yu:1:0:1,']) {
    expect(parseCloudProgress(bad, BUILTIN_LEVEL_IDS)).toBeNull()
  }
  expect(parseCloudProgress('gone:1:0:1', BUILTIN_LEVEL_IDS)).toEqual({})
})

test('解锁集往返只含内置关卡', () => {
  const raw = serializeUnlocks([ids[0], 'my-diy', ids[3]], BUILTIN_LEVEL_IDS)
  expect([...parseUnlocks(raw, BUILTIN_LEVEL_IDS)]).toEqual([ids[0], ids[3]])
  expect(parseUnlocks('', BUILTIN_LEVEL_IDS).size).toBe(0)
})

test('cloud validation is atomic for invalid star masks, duplicates and large values', () => {
  const valid = `${ids[0]}:12:4:1`
  for (const mask of [0, 2, 3.5, 4, 6, 8]) {
    expect(parseCloudProgress(`${valid},${ids[1]}:7:4:${mask}`, BUILTIN_LEVEL_IDS)).toBeNull()
  }
  expect(parseCloudProgress([valid, valid].join(','), BUILTIN_LEVEL_IDS)).toBeNull()
  expect(parseCloudProgress('a'.repeat(CLOUD_VALUE_MAX) + ':1:1:1', BUILTIN_LEVEL_IDS)).toBeNull()
})

test('reading back a rounded score preserves local precision while merging stars', () => {
  const local = entry(12.34, 4.04, 1)
  expect(restorePrecision(entry(12.3, 4, 3), local)).toEqual({ time: 12.34, extra: 4.04, stars: 3 })
  expect(restorePrecision(entry(12.1, 4, 3), local).time).toBe(12.1)
})
