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

test('UnlockStore：has/add/serialize 往返，id 非字符串被忽略', () => {
  const s = new UnlockStore('{"v":1,"ids":["a",1,null]}')
  expect(s.snapshot()).toEqual(['a'])
  expect(s.has('a')).toBe(true)
  expect(s.has('b')).toBe(false)
  s.add('b')
  expect(s.has('b')).toBe(true)
  const round = new UnlockStore(s.serialize())
  expect(round.snapshot().sort()).toEqual(['a', 'b'])
})
