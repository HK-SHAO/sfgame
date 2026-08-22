import { expect, test } from 'vitest'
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
  // 投币枚数不累计——coin 只表「是否投过」，1 分封顶
  expect(engagePoints({ follow: true, like: true, coin: true, favorite: false })).toBe(3)
  expect(engagePoints(full)).toBe(4)
})

test('UnlockStore：空/损坏/未知版本载荷回空，合法载荷还原', () => {
  expect(new UnlockStore(null).snapshot()).toEqual([])
  expect(new UnlockStore('').snapshot()).toEqual([])
  expect(new UnlockStore('not-json').snapshot()).toEqual([])
  expect(new UnlockStore('{"v":1,"ids":"oops"}').snapshot()).toEqual([]) // ids 非数组
  expect(new UnlockStore('{"v":999,"ids":["a"]}').snapshot()).toEqual([]) // 未知版本拒绝
  expect(new UnlockStore('{"ids":["a"]}').snapshot()).toEqual([]) // 缺版本拒绝
  expect(new UnlockStore('{"v":1,"ids":["a","b","a"]}').snapshot().sort()).toEqual(['a', 'b']) // 去重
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
  // 4 分依次解锁 4 关，全部成功
  for (const id of ['l1', 'l2', 'l3', 'l4']) {
    expect(s.tryAdd(id, engagePoints(full))).toBe(true)
  }
  expect(s.size).toBe(4)
  // 第 5 关：积分不足，拒绝
  expect(s.tryAdd('l5', engagePoints(full))).toBe(false)
  expect(s.size).toBe(4)
})

test('重复解锁不重复消耗：同一关 tryAdd 两次只算一次', () => {
  const s = new UnlockStore(null)
  expect(s.tryAdd('l1', engagePoints(full))).toBe(true)
  expect(s.tryAdd('l1', engagePoints(full))).toBe(false) // 已解锁，拒绝且不增加 size
  expect(s.size).toBe(1)
})

test('互动取消后积分回退，可用积分随之下降（不可透支）', () => {
  const s = new UnlockStore(null)
  // 1 互动（follow）= 1 分，解锁 1 关花光
  expect(s.tryAdd('l1', 1)).toBe(true)
  expect(s.tryAdd('l2', 1)).toBe(false) // 只有 1 分，第 2 关拒绝
  // 互动取消（0 分）：已解锁数 1 > 0，任何新解锁都被拒（不会透支）
  expect(s.tryAdd('l2', 0)).toBe(false)
  expect(s.size).toBe(1)
})
