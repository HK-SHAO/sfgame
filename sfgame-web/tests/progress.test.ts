import { expect, test } from 'vitest'
import { PlayerProgress, type ProgressStorage } from '../app/game/progress.ts'
import { BUILTIN_LEVEL_HASHES } from '../app/game/levels.ts'

function memStorage(): { storage: ProgressStorage; raw(): string | null } {
  let raw: string | null = null
  return {
    storage: {
      get: () => raw,
      set: (v) => {
        raw = v
      },
    },
    raw: () => raw,
  }
}

test('只记最佳：新纪录覆盖、非新纪录返回 -1、completed 反映有无记录', () => {
  const { storage } = memStorage()
  const p = new PlayerProgress(storage)
  const entry = (time: number, extra = 0, at: number) => ({ time, extra, at })
  expect(p.record('h1', entry(20, 0, 1))).toBe(0)
  expect(p.record('h1', entry(15, 0, 2))).toBe(0)
  expect(p.record('h1', entry(30, 0, 3))).toBe(-1)
  expect(p.best('h1')?.total).toBe(15)
  // 同总耗时不算新纪录（稳定排序语义）
  expect(p.record('h1', entry(15, 0, 4))).toBe(-1)
  expect(p.record('h1', entry(10, 2, 5))).toBe(0)
  expect(p.best('h1')?.total).toBe(12)
  // 不同 hash 互不影响（关卡改版/内联 DIY 不串号）
  expect(p.best('h2')).toBeUndefined()

  const q = new PlayerProgress(memStorage().storage)
  expect(q.completed('h1')).toBe(false)
  q.record('h1', { time: 9, extra: 0, at: 1 })
  expect(q.completed('h1')).toBe(true)
})

test('旧版 top3 数组载荷兼容：取最优一条，多余字段忽略', () => {
  const old = memStorage()
  old.storage.set(
    JSON.stringify({
      v: 1,
      levels: {
        h1: [
          { time: 'x', extra: 0, at: 1 },
          { time: 5, extra: 0, sources: [{ x: 1, y: 2, kind: 'hot' }], at: 2 },
          { time: 6, extra: 1, sources: [], at: 3 },
          { time: 7, extra: 2, at: 4 },
        ],
      },
    }),
  )
  const p = new PlayerProgress(old.storage)
  expect(p.best('h1')?.total).toBe(5)
  // 单条非数组载荷也可读
  old.storage.set(JSON.stringify({ v: 1, levels: { h1: { time: 8, extra: 1, at: 1 } } }))
  expect(new PlayerProgress(old.storage).best('h1')?.total).toBe(9)
})

test('损坏数据容错：非法 JSON/未知版本/非法条目安全回落', () => {
  const bad = memStorage()
  bad.storage.set('not-json{{')
  expect(new PlayerProgress(bad.storage).best('h1')).toBeUndefined()

  const vOld = memStorage()
  vOld.storage.set(JSON.stringify({ v: 2, levels: {} }))
  expect(new PlayerProgress(vOld.storage).best('h1')).toBeUndefined()
})

test('负值条目被拒：不为毒化最佳纪录留后门（R3-02 回归守护）', () => {
  const { storage } = memStorage()
  storage.set(JSON.stringify({ v: 1, levels: { h1: { time: -5, extra: 0, at: 1 } } }))
  const p = new PlayerProgress(storage)
  expect(p.best('h1')).toBeUndefined() // 负条目视为损坏，不再进入纪录集
  expect(p.record('h1', { time: 1, extra: 0, at: 2 })).toBe(0) // 合法新纪录可写入
})

test('内联条目修剪：超 50 条按写入时间裁最旧（内置 hash 永不动）', () => {
  const { storage, raw } = memStorage()
  const p = new PlayerProgress(storage)
  const builtin = [...BUILTIN_LEVEL_HASHES][0]
  for (let i = 0; i < 51; i++) p.record(`inline-${i}`, { time: 10 + i, extra: 0, at: 1000 + i })
  p.record(builtin, { time: 1, extra: 0, at: 1 })
  const data = JSON.parse(raw() ?? '{}') as { levels: Record<string, unknown> }
  const inline = Object.keys(data.levels).filter((k) => k.startsWith('inline-'))
  expect(inline.length).toBe(50) // 最旧 1 条被裁
  expect(data.levels[builtin]).toBeDefined() // 内置条目不动（即使 at 最旧）
})

test('云档 merge：只接受改进（total 更小），慢的不覆盖；变更持久化并通知订阅', () => {
  const { storage, raw } = memStorage()
  const p = new PlayerProgress(storage)
  p.record('h1', { time: 20, extra: 0, at: 1 })

  let notified = 0
  const off = p.subscribe(() => notified++)

  expect(p.merge({ h1: { time: 30, extra: 0 } })).toBe(false) // 更慢：拒绝
  expect(p.merge({ h1: { time: 15, extra: 0 } })).toBe(true) // 更快：落入
  expect(p.best('h1')?.total).toBe(15)
  expect(p.merge({ h2: { time: 5, extra: 1 } })).toBe(true) // 新关卡：落入
  expect(p.best('h2')?.total).toBe(6)
  expect(p.merge({ h3: { time: -1, extra: 0 }, h4: { time: Number.NaN, extra: 0 } })).toBe(false) // 非法条目跳过
  expect(notified).toBe(2)
  off()

  // 变更已写存储：重新加载同值
  const q = new PlayerProgress(storage)
  expect(q.best('h1')?.total).toBe(15)
  expect(q.best('h2')?.total).toBe(6)
  expect(raw()).not.toBeNull()
})

test('snapshot 反映全部条目，subscribe 返回注销函数', () => {
  const { storage } = memStorage()
  const p = new PlayerProgress(storage)
  expect(Object.keys(p.snapshot())).toEqual([])
  p.record('h1', { time: 3, extra: 0, at: 1 })
  expect(p.snapshot().h1?.total).toBe(3)
  let n = 0
  const off = p.subscribe(() => n++)
  off()
  p.record('h2', { time: 4, extra: 0, at: 2 })
  expect(n).toBe(0)
})
