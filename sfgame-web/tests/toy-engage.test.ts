import { expect, test } from 'vite-plus/test'
import { EMPTY_ENGAGE, engagePoints, ENGAGE_POINT, type EngageState } from '../app/toy/engage.ts'
import { UnlockStore } from '../app/toy/unlock.ts'

const full: EngageState = { follow: true, like: true, coin: true, favorite: true }

test('积分派生：每种互动各值 1 分，未做不计分', () => {
  expect(engagePoints(EMPTY_ENGAGE)).toBe(0)
  expect(engagePoints({ ...EMPTY_ENGAGE, follow: true })).toBe(1)
  expect(engagePoints({ ...EMPTY_ENGAGE, like: true, favorite: true })).toBe(2)
  expect(engagePoints(full)).toBe(4)
  expect(ENGAGE_POINT).toBe(1)
})

test('积分派生：重复互动不重复计分（状态是布尔，天然幂等）', () => {
  expect(engagePoints({ follow: true, like: true, coin: true, favorite: false })).toBe(3)
  expect(engagePoints(full)).toBe(4)
})

test('UnlockStore：空/损坏/未知版本载荷回空，合法载荷还原', () => {
  expect(new UnlockStore(null).snapshot()).toEqual([])
  expect(new UnlockStore('').snapshot()).toEqual([])
  expect(new UnlockStore('not-json').snapshot()).toEqual([])
  expect(new UnlockStore('{"v":1,"ids":"oops"}').snapshot()).toEqual([])
  expect(new UnlockStore('{"v":999,"ids":["a"]}').snapshot()).toEqual([])
  expect(new UnlockStore('{"ids":["a"]}').snapshot()).toEqual([])
  expect(new UnlockStore('{"v":1,"ids":["a","b","a"]}').snapshot().sort()).toEqual(['a', 'b'])
})

test('UnlockStore：has/serialize 往返，id 非字符串被忽略', () => {
  const s = new UnlockStore('{"v":1,"ids":["a",1,null]}')
  expect(s.snapshot()).toEqual(['a'])
  expect(s.has('a')).toBe(true)
  expect(s.has('b')).toBe(false)
  const round = new UnlockStore(s.serialize())
  expect(round.snapshot().sort()).toEqual(['a'])
})

test('积分守恒：4 互动只能解锁 4 关，花完即空，无法无限解锁', () => {
  const s = new UnlockStore(null)
  for (const id of ['l1', 'l2', 'l3', 'l4']) {
    expect(s.tryAdd(id, engagePoints(full))).toBe(true)
  }
  expect(s.size).toBe(4)
  expect(s.tryAdd('l5', engagePoints(full))).toBe(false)
  expect(s.size).toBe(4)
})

test('重复解锁不重复消耗：同一关 tryAdd 两次只算一次', () => {
  const s = new UnlockStore(null)
  expect(s.tryAdd('l1', engagePoints(full))).toBe(true)
  expect(s.tryAdd('l1', engagePoints(full))).toBe(false)
  expect(s.size).toBe(1)
})

test('互动取消后积分回退，可用积分随之下降（不可透支）', () => {
  const s = new UnlockStore(null)
  expect(s.tryAdd('l1', 1)).toBe(true)
  expect(s.tryAdd('l2', 1)).toBe(false)
  expect(s.tryAdd('l2', 0)).toBe(false)
  expect(s.size).toBe(1)
})

test('retired levels do not consume points and invalid balances cannot unlock levels', () => {
  const store = new UnlockStore('{"v":1,"ids":["old","live"]}', new Set(['live']))
  expect(store.snapshot()).toEqual(['live'])
  expect(store.tryAdd('test', NaN)).toBe(false)
  const updates: string[][] = []
  const off = store.subscribe(() => updates.push(store.snapshot()))
  store.addFromCloud('remote')
  store.addFromCloud('remote')
  off()
  store.tryAdd('new', 3)
  expect(updates).toEqual([['live', 'remote']])
})
