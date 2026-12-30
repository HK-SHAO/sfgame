import { expect, test } from 'vite-plus/test'
import { GhostRecorder, decodeGhost, encodeGhost, sampleGhost } from '../app/game/ghost.ts'
import { BUILTIN_LEVEL_IDS } from '../app/game/levels.ts'
import type { KeyValueStore } from '../app/core/store.ts'
import { PlayerProgress, STORAGE_KEY } from '../app/game/progress.ts'
import { ALL_STARS, countStars, STAR, starsFor } from '../app/game/stars.ts'

function memStore(init: Record<string, string> = {}) {
  const data = new Map(Object.entries(init))
  const store: KeyValueStore = {
    get: (k) => data.get(k) ?? null,
    set: (k, v) => void data.set(k, v),
    remove: (k) => void data.delete(k),
  }
  return { store, data }
}

const run = (time: number, extra = 0, stars = 1, at = 1) => ({ time, extra, stars, at })
const path = () => {
  const r = new GhostRecorder()
  for (let i = 0; i <= 10; i++) r.push(i * 0.1, { x: i, y: 20 - i })
  return r.path()
}

test('最佳耗时取小、星跨局累积', () => {
  const p = new PlayerProgress(memStore().store)
  expect(p.record('a', run(20, 4, STAR.clear))).toEqual({ best: true, gained: STAR.clear })
  expect(p.record('a', run(40, 4, STAR.clear | STAR.feathers))).toEqual({ best: false, gained: STAR.feathers })
  expect(p.best('a')).toMatchObject({ total: 24, stars: STAR.clear | STAR.feathers })
  expect(p.record('a', run(10, 4, STAR.clear | STAR.pace))).toEqual({ best: true, gained: STAR.pace })
  expect(p.best('a')).toMatchObject({ total: 14, stars: ALL_STARS })
  expect(p.record('a', run(14, 0))).toEqual({ best: false, gained: 0 })
})

test('持久化往返；损坏载荷与非法条目被丢弃', () => {
  const m = memStore()
  new PlayerProgress(m.store).record('a', run(9, 4, 3))
  expect(new PlayerProgress(m.store).best('a')).toMatchObject({ total: 13, stars: 3 })
  expect(new PlayerProgress(memStore({ [STORAGE_KEY]: '{oops' }).store).completed('a')).toBe(false)
  const bad = { a: run(-1), b: run(1, 0, 9), c: { time: 'x' }, d: run(5) }
  const p = new PlayerProgress(memStore({ [STORAGE_KEY]: JSON.stringify({ levels: bad }) }).store)
  expect(Object.keys(p.snapshot())).toEqual(['d'])
})

test('自制关卡超 50 条裁最旧并连带影子，内置不动', () => {
  const m = memStore()
  const p = new PlayerProgress(m.store)
  const builtin = [...BUILTIN_LEVEL_IDS][0]
  p.record(builtin, run(1, 0, 1, 0))
  for (let i = 0; i < 51; i++) p.record(`diy${i}`, run(9, 0, 1, 100 + i), path())
  expect(p.completed('diy0')).toBe(false)
  expect(p.ghost('diy0')).toBeNull()
  expect(p.completed('diy1')).toBe(true)
  expect(p.completed(builtin)).toBe(true)
})

test('云档合并：耗时取小、星取并集，只在有变化时通知', () => {
  const p = new PlayerProgress(memStore().store)
  p.record('a', run(20, 0, STAR.clear))
  let hits = 0
  p.subscribe(() => hits++)
  expect(p.merge({ a: { time: 30, extra: 0, stars: STAR.clear } })).toBe(false)
  expect(p.merge({ a: { time: 30, extra: 0, stars: STAR.clear | STAR.pace } })).toBe(true)
  expect(p.best('a')).toMatchObject({ total: 20, stars: 3 })
  expect(p.merge({ b: { time: Number.NaN, extra: 0, stars: 1 } })).toBe(false)
  expect(hits).toBe(1)
})

test('影子只随新纪录覆盖', () => {
  const p = new PlayerProgress(memStore().store)
  p.record('a', run(10), path())
  const first = p.ghost('a')
  expect(first).toEqual(path())
  p.record('a', run(20, 0, 3), new Int16Array([1, 1]))
  expect(p.ghost('a')).toEqual(first)
})

test('影子采样：插值、越界为空、高倍速跨点不错位', () => {
  const g = path()
  expect(sampleGhost(g, 0.25)).toMatchObject({ x: 2.5, y: 17.5 })
  expect(sampleGhost(g, 99)).toBeNull()
  expect(decodeGhost(encodeGhost(g))).toEqual(g)
  expect(decodeGhost('!!')).toBeNull()
  const r = new GhostRecorder()
  r.push(0, { x: 0, y: 0 })
  r.push(0.4, { x: 4, y: 0 })
  expect(r.path().length / 2).toBe(5)
})

test('三星：过关必得；缺省条件视为达成', () => {
  const level = { par: 20, feathers: [0, 0] }
  expect(starsFor({ total: 30, feathers: 0 }, level)).toBe(STAR.clear)
  expect(starsFor({ total: 20, feathers: 1 }, level)).toBe(STAR.clear | STAR.pace)
  expect(starsFor({ total: 30, feathers: 2 }, level)).toBe(STAR.clear | STAR.feathers)
  expect(starsFor({ total: 99, feathers: 0 }, { feathers: [] })).toBe(ALL_STARS)
  expect(countStars(5)).toBe(2)
})

test('a faster cloud score drops the stale ghost, new stars alone preserve it', () => {
  const p = new PlayerProgress(memStore().store)
  p.record('level', run(12), path())
  p.merge({ level: run(15, 0, 3) })
  expect(p.ghost('level')).toEqual(path())
  p.merge({ level: run(9) })
  expect(p.best('level')).toMatchObject({ total: 9, stars: 3 })
  expect(p.ghost('level')).toBeNull()
})

test('damaged scores and inherited keys cannot unlock levels', () => {
  const p = new PlayerProgress(memStore().store)
  expect(p.completed('constructor')).toBe(false)
  for (const invalid of [run(Number.MAX_VALUE, Number.MAX_VALUE), run(5, 0, 2), run(2, 0, 6)]) {
    expect(p.record('invalid', invalid).best).toBe(false)
  }
})
