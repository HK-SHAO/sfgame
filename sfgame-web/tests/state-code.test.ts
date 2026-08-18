import { expect, test } from 'vitest'
import { decodeStateCode, encodeStateCode, urlState } from '../app/game/state.ts'

// node 无 window：urlState 写入只更新内存值（pushState 无操作），可直接驱动编解码
test('关卡码往返：单 token，无摆法仅 lv', () => {
  urlState.set('lv', { id: 'fu-yao' })
  urlState.clear('s')
  expect(encodeStateCode()).toBe('fu-yao')
  expect(decodeStateCode('fu-yao')).toEqual({ lv: { id: 'fu-yao' }, sources: [] })
})

test('关卡码往返：带摆法（含负坐标无歧义）', () => {
  urlState.set('lv', { id: 'chu-shuang' })
  urlState.set('s', [
    { x: 12.5, y: 3, kind: 'hot' },
    { x: -8, y: 6.2, kind: 'cold' },
  ])
  const code = encodeStateCode()
  expect(code).toBe('chu-shuang:12.5,3,h_-8,6.2,c')
  expect(decodeStateCode(code)).toEqual({
    lv: { id: 'chu-shuang' },
    sources: [
      { x: 12.5, y: 3, kind: 'hot' },
      { x: -8, y: 6.2, kind: 'cold' },
    ],
  })
})

test('宽容于传输：聊天换行/空格不影响解析', () => {
  expect(decodeStateCode(' fu-yao : 1,2,h _ 3,4,c \n')).toEqual({
    lv: { id: 'fu-yao' },
    sources: [
      { x: 1, y: 2, kind: 'hot' },
      { x: 3, y: 4, kind: 'cold' },
    ],
  })
})

test('严格于语义：缺 lv / 坏 lv / s 段全垃圾一律拒绝', () => {
  expect(decodeStateCode('')).toBeNull()
  expect(decodeStateCode(':1,2,h')).toBeNull()
  expect(decodeStateCode('fu-yao:garbage')).toBeNull()
  expect(decodeStateCode('fu-yao:')).toEqual({ lv: { id: 'fu-yao' }, sources: [] })
  // 部分坏项沿用 list codec 的丢弃语义，好项保留
  expect(decodeStateCode('fu-yao:bad_1,2,h')).toEqual({
    lv: { id: 'fu-yao' },
    sources: [{ x: 1, y: 2, kind: 'hot' }],
  })
})
