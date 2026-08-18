import { expect, test } from 'vitest'
import { decodeStateCode, encodeStateCode, urlState } from '../app/game/state.ts'

// node 无 window：urlState 写入只更新内存值（pushState 无操作），可直接驱动编解码
test('关卡码往返：无摆法仅 lv', () => {
  urlState.set('lv', { id: 'fu-yao' })
  urlState.clear('s')
  expect(encodeStateCode()).toBe('lv=fu-yao')
  expect(decodeStateCode('lv=fu-yao')).toEqual({ lv: { id: 'fu-yao' }, sources: [] })
})

test('关卡码往返：带摆法', () => {
  urlState.set('lv', { id: 'chu-shuang' })
  urlState.set('s', [
    { x: 12.5, y: 3, kind: 'hot' },
    { x: 8, y: 6.2, kind: 'cold' },
  ])
  const code = encodeStateCode()
  expect(code).toBe('lv=chu-shuang&s=12.5-3-h_8-6.2-c')
  expect(decodeStateCode(code)).toEqual({
    lv: { id: 'chu-shuang' },
    sources: [
      { x: 12.5, y: 3, kind: 'hot' },
      { x: 8, y: 6.2, kind: 'cold' },
    ],
  })
})

test('宽容解析：问号前缀、空白分隔、多余空白', () => {
  expect(decodeStateCode(' ?lv=fu-yao & s=1-2-h ')).toEqual({
    lv: { id: 'fu-yao' },
    sources: [{ x: 1, y: 2, kind: 'hot' }],
  })
})

test('非法输入一律 null：缺 lv / 未知键 / 无等号 / 坏摆法项', () => {
  expect(decodeStateCode('')).toBeNull()
  expect(decodeStateCode('s=1-2-h')).toBeNull()
  expect(decodeStateCode('lv=fu-yao&x=1')).toBeNull()
  expect(decodeStateCode('lvfu-yao')).toBeNull()
  expect(decodeStateCode('lv=fu-yao&s=abc')).toEqual({ lv: { id: 'fu-yao' }, sources: [] })
})
