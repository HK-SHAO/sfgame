import { expect, test } from 'vitest'
import { BUILTIN_LEVEL_IDS, LEVELS } from '../app/game/levels.ts'
import type { ScoreEntry } from '../app/game/progress.ts'
import {
  CLOUD_PROGRESS_KEY,
  CLOUD_VALUE_MAX,
  LEGACY_CLOUD_PROGRESS_KEY,
  migrateCloudKeys,
  parseCloudProgress,
  parseUnlocks,
  serializeCloudProgress,
  serializeUnlocks,
  UNLOCKS_CLOUD_KEY,
} from '../app/toy/cloud.ts'

const entry = (time: number, extra: number): ScoreEntry => ({ time, extra, total: time + extra, at: 1 })

test('key 与上限契约钉死', () => {
  expect(CLOUD_PROGRESS_KEY).toBe('progress-v2')
  expect(LEGACY_CLOUD_PROGRESS_KEY).toBe('progress-v1')
  expect(/^[a-zA-Z0-9_-]{1,128}$/.test(CLOUD_PROGRESS_KEY)).toBe(true)
  expect(CLOUD_VALUE_MAX).toBe(1024)
})

test('序列化：只收内置关卡（id 键），时间 1 位小数，满载远低于 1KB', () => {
  const builtin = [...BUILTIN_LEVEL_IDS]
  const snapshot: Record<string, ScoreEntry> = {}
  for (const id of builtin) snapshot[id] = entry(12.34, 4)
  snapshot['inline-diy'] = entry(1, 0) // 非内置：剔除
  const raw = serializeCloudProgress(snapshot, BUILTIN_LEVEL_IDS)
  expect(raw).not.toContain('inline-diy')
  expect(raw.split(',').length).toBe(builtin.length)
  expect(raw).toContain(`${builtin[0]}:12.3:4`)
  expect(new TextEncoder().encode(raw).length).toBeLessThan(CLOUD_VALUE_MAX)
})

test('往返：序列化 → 反序列化还原全部内置条目', () => {
  const builtin = [...BUILTIN_LEVEL_IDS]
  const snapshot: Record<string, ScoreEntry> = {}
  for (let i = 0; i < builtin.length; i++) snapshot[builtin[i]] = entry(10 + i * 0.5, i)
  const parsed = parseCloudProgress(serializeCloudProgress(snapshot, BUILTIN_LEVEL_IDS))
  expect(parsed).not.toBeNull()
  for (const id of builtin) {
    expect(parsed?.[id]?.time).toBe(snapshot[id].time)
    expect(parsed?.[id]?.extra).toBe(snapshot[id].extra)
  }
})

test('反序列化容错：空串 = 空档；损坏载荷整体拒绝落 null', () => {
  expect(parseCloudProgress('')).toEqual({})
  expect(parseCloudProgress('BAD-KEY:1:0')).toBeNull() // 大写非法
  expect(parseCloudProgress('abc:xx:0')).toBeNull() // 非数值
  expect(parseCloudProgress('abc:-1:0')).toBeNull() // 负时间
  expect(parseCloudProgress('abc:1')).toBeNull() // 缺 extra 段
  expect(parseCloudProgress('abc:1:0,')).toBeNull() // 尾部空项
})

test('云档键迁移：旧 v1 全字段 hash 归一化到 id 键，剔除非内置', () => {
  const entries = {
    '17q6afj': { time: 12, extra: 1 }, // luo-yu 旧全字段 hash → id
    'inline-diy': { time: 3, extra: 0 }, // 非内置 → 剔除
  }
  const migrated = migrateCloudKeys(entries)
  expect(migrated['luo-yu']).toEqual({ time: 12, extra: 1 })
  expect('inline-diy' in migrated).toBe(false)
})

test('云档键迁移：已是内置 id 的条目原样保留', () => {
  const firstId = LEVELS[0].id
  const migrated = migrateCloudKeys({ [firstId]: { time: 5, extra: 0 } })
  expect(migrated[firstId]).toEqual({ time: 5, extra: 0 })
})

// ---- 积分解锁（unlocks）云同步 ----

test('unlocks key 契约钉死', () => {
  expect(UNLOCKS_CLOUD_KEY).toBe('unlocks-v1')
  expect(/^[a-zA-Z0-9_-]{1,128}$/.test(UNLOCKS_CLOUD_KEY)).toBe(true)
})

test('unlocks 序列化：只收内置 id，逗号连接，满载远低于 1KB', () => {
  const builtin = [...BUILTIN_LEVEL_IDS]
  const raw = serializeUnlocks([builtin[0], 'inline-diy', builtin[1]], BUILTIN_LEVEL_IDS)
  expect(raw).toBe(`${builtin[0]},${builtin[1]}`) // DIY 剔除
  expect(new TextEncoder().encode(raw).length).toBeLessThan(CLOUD_VALUE_MAX)
  expect(serializeUnlocks([], BUILTIN_LEVEL_IDS)).toBe('')
})

test('unlocks 往返：序列化 → 反序列化还原内置 id 集', () => {
  const builtin = [...BUILTIN_LEVEL_IDS]
  const ids = builtin.slice(0, 3)
  const parsed = parseUnlocks(serializeUnlocks(ids, BUILTIN_LEVEL_IDS), BUILTIN_LEVEL_IDS)
  expect(parsed).not.toBeNull()
  expect([...parsed!]).toEqual(ids)
  expect(parseUnlocks('', BUILTIN_LEVEL_IDS)).toEqual(new Set())
})

test('unlocks 容错：非法 id / 非内置 id 整体拒绝落 null', () => {
  expect(parseUnlocks('BAD-ID', BUILTIN_LEVEL_IDS)).toBeNull() // 大写非法
  expect(parseUnlocks('inline-diy', BUILTIN_LEVEL_IDS)).toBeNull() // 非内置
  expect(parseUnlocks('luo-yu,invalid!', BUILTIN_LEVEL_IDS)).toBeNull() // 任一非法整体拒绝
  expect(parseUnlocks('luo-yu,', BUILTIN_LEVEL_IDS)).toBeNull() // 尾部空项
})
