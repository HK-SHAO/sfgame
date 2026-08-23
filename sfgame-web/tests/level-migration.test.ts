import { expect, test } from 'vitest'
import { LEGACY_HASH_TO_ID } from '../app/game/level-migration.ts'
import { LEVELS, BUILTIN_LEVEL_IDS } from '../app/game/levels.ts'
import { PlayerProgress, type ProgressStorage } from '../app/game/progress.ts'

function memStorage(): { storage: ProgressStorage; raw(): string | null } {
  let raw: string | null = null
  return {
    storage: { get: () => raw, set: (v) => (raw = v) },
    raw: () => raw,
  }
}

// 迁移映射覆盖度：每个内置关卡都能从旧 hash 映射回 id
test('迁移映射覆盖全部内置关卡（25 关当前 hash + 22-25 旧 hash）', () => {
  const ids = new Set<string>(Object.values(LEGACY_HASH_TO_ID))
  for (const l of LEVELS) {
    expect(ids.has(l.id)).toBe(true)
  }
  // 映射值都是有效内置 id
  for (const id of Object.values(LEGACY_HASH_TO_ID)) {
    expect(BUILTIN_LEVEL_IDS.has(id)).toBe(true)
  }
  // 22-25 旧 hash 也在映射中（兼容更早版本存档）
  expect(LEGACY_HASH_TO_ID['7hx2y6']).toBe('feng-ling')
  expect(LEGACY_HASH_TO_ID['1j56o8h']).toBe('kou-men')
  expect(LEGACY_HASH_TO_ID['nmcnjr']).toBe('yun-tan')
  expect(LEGACY_HASH_TO_ID['wij71x']).toBe('man-tian')
})

// v1 旧全字段 hash 载荷 → id 键：迁移后进度在 id 键下可查
test('v1 旧全字段 hash 迁移到关卡 id 键', () => {
  const { storage } = memStorage()
  const legacyRaw = JSON.stringify({
    v: 1,
    levels: { '17q6afj': { time: 20, extra: 1, at: 1 } }, // luo-yu 旧全字段 hash
  })
  const p = new PlayerProgress(storage, legacyRaw)
  expect(p.best('luo-yu')?.total).toBe(21) // 迁移到 id 键
  // 迁移后写入 v2：新纪录基于 id 键正常记录
  expect(p.record('luo-yu', { time: 10, extra: 0, at: 2 })).toBe(0)
  expect(p.best('luo-yu')?.total).toBe(10)
})

// 迁移只补缺：v2 已有 id 键时，v1 迁移不覆盖更新的记录
test('v2 已有键优先，v1 迁移不覆盖新记录', () => {
  const { storage } = memStorage()
  storage.set(JSON.stringify({ v: 2, levels: { 'luo-yu': { time: 5, extra: 0, at: 100 } } }))
  const legacyRaw = JSON.stringify({ v: 1, levels: { '17q6afj': { time: 20, extra: 1, at: 1 } } })
  const p = new PlayerProgress(storage, legacyRaw)
  expect(p.best('luo-yu')?.total).toBe(5) // v2 更快的记录保留
})

// v1 的 DIY 旧 hash（不在映射中）原样保留（DIY 内容 hash 键，与 progressKey DIY 分支同口径）
test('v1 DIY 旧 hash 原样保留', () => {
  const { storage } = memStorage()
  const legacyRaw = JSON.stringify({ v: 1, levels: { 'zzzzzz': { time: 3, extra: 0, at: 1 } } })
  const p = new PlayerProgress(storage, legacyRaw)
  expect(p.best('zzzzzz')?.total).toBe(3)
})
