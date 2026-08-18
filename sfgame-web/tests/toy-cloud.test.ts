import { expect, test } from 'vitest'
import { BUILTIN_LEVEL_HASHES } from '../app/game/levels.ts'
import type { ScoreEntry } from '../app/game/progress.ts'
import {
  CLOUD_PROGRESS_KEY,
  CLOUD_VALUE_MAX,
  parseCloudProgress,
  serializeCloudProgress,
} from '../app/toy/cloud.ts'

const entry = (time: number, extra: number): ScoreEntry => ({ time, extra, total: time + extra, at: 1 })

test('key 与上限契约钉死', () => {
  expect(CLOUD_PROGRESS_KEY).toBe('progress-v1')
  expect(/^[a-zA-Z0-9_-]{1,128}$/.test(CLOUD_PROGRESS_KEY)).toBe(true)
  expect(CLOUD_VALUE_MAX).toBe(1024)
})

test('序列化：只收内置关卡，时间 1 位小数，满载远低于 1KB', () => {
  const builtin = [...BUILTIN_LEVEL_HASHES]
  const snapshot: Record<string, ScoreEntry> = {}
  for (const h of builtin) snapshot[h] = entry(12.34, 4)
  snapshot['inline-diy'] = entry(1, 0) // 非内置：剔除
  const raw = serializeCloudProgress(snapshot, BUILTIN_LEVEL_HASHES)
  expect(raw).not.toContain('inline-diy')
  expect(raw.split(',').length).toBe(builtin.length)
  expect(raw).toContain(`${builtin[0]}:12.3:4`)
  expect(new TextEncoder().encode(raw).length).toBeLessThan(CLOUD_VALUE_MAX)
})

test('往返：序列化 → 反序列化还原全部内置条目', () => {
  const builtin = [...BUILTIN_LEVEL_HASHES]
  const snapshot: Record<string, ScoreEntry> = {}
  for (let i = 0; i < builtin.length; i++) snapshot[builtin[i]] = entry(10 + i * 0.5, i)
  const parsed = parseCloudProgress(serializeCloudProgress(snapshot, BUILTIN_LEVEL_HASHES))
  expect(parsed).not.toBeNull()
  for (const h of builtin) {
    expect(parsed?.[h]?.time).toBe(snapshot[h].time)
    expect(parsed?.[h]?.extra).toBe(snapshot[h].extra)
  }
})

test('反序列化容错：空串 = 空档；损坏载荷整体拒绝落 null', () => {
  expect(parseCloudProgress('')).toEqual({})
  expect(parseCloudProgress('BAD-HASH:1:0')).toBeNull() // 大写非法
  expect(parseCloudProgress('abc:xx:0')).toBeNull() // 非数值
  expect(parseCloudProgress('abc:-1:0')).toBeNull() // 负时间
  expect(parseCloudProgress('abc:1')).toBeNull() // 缺 extra 段
  expect(parseCloudProgress('abc:1:0,')).toBeNull() // 尾部空项
})
