import { expect, test } from 'vite-plus/test'
import { codecs } from '../app/core/url-state.ts'
import { lvCodec, sCodec, snapCoord, sourceItem } from '../app/game/state.ts'
import { toBase64Url } from '../app/core/base64.ts'
import type { SourcePlacement } from '../app/game/types.ts'

test('源编解码：URL 精度往返稳定、负坐标无歧义、非法项丢弃、全程零百分号', () => {
  const cases: SourcePlacement[] = [
    { x: 20, y: 44, kind: 'hot' },
    { x: 36.25, y: 28, kind: 'hot' },
    { x: 50, y: 16.7, kind: 'cold' },
    { x: -3.5, y: -12, kind: 'cold' },
  ]
  for (const s of cases) {
    expect(sourceItem.decode(sourceItem.encode(s))).toEqual({
      x: snapCoord(s.x),
      y: snapCoord(s.y),
      kind: s.kind,
    })
  }
  expect(sourceItem.encode({ x: 20, y: 44, kind: 'hot' })).toBe('20,44,h')
  expect(sourceItem.encode({ x: 20.3, y: 44.5, kind: 'hot' })).toBe('20.3,44.5,h')
  expect(sourceItem.encode({ x: -3.25, y: -12, kind: 'cold' })).toBe('-3.25,-12,c')
  expect(sourceItem.decode('a,b,c')).toBeNull()
  expect(sourceItem.decode('20,44,x')).toBeNull()
  expect(sourceItem.decode('20,44')).toBeNull()
  expect(sourceItem.decode('20,,h')).toBeNull()

  const list = codecs.list<SourcePlacement>([], sourceItem, '_')
  const raw = list.encode([
    { x: 20, y: 44, kind: 'hot' },
    { x: 36, y: 28, kind: 'cold' },
  ])
  expect(raw).toBe('20,44,h_36,28,c')
  expect(raw).not.toMatch(/%/)
  expect(list.decode('20,44,h_bad_x,9,h')).toEqual([{ x: 20, y: 44, kind: 'hot' }])
})

test('lv 解码：超长内联载荷被拒（防恶意 URL 驱动无界工作量）', () => {
  expect(lvCodec.decode(lvCodec.encode({ id: 'luo-yu' }))).toEqual({ id: 'luo-yu' })
  const json = JSON.stringify({ id: 'cr' })
  const encoded = lvCodec.encode({ json })
  expect(lvCodec.decode(encoded)).toEqual({ json })
  const big = toBase64Url(new TextEncoder().encode('{'.repeat(20_000)))
  expect(lvCodec.decode(big)).toBeNull()
})

test('oversized source layouts are discarded before splitting', () => {
  expect(sCodec.decode('1,2,h_'.repeat(10000))).toEqual([])
  expect(sCodec.decode('1,2,h')).toHaveLength(1)
})
