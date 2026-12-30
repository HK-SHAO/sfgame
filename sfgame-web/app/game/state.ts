import { fromBase64Url, toBase64Url } from '../core/base64.ts'
import { UrlState, codecs, type UrlStateCodec, type UrlStateListCodec } from '../core/url-state.ts'
import { ID_PATTERN } from './level-validate.ts'
import type { SourcePlacement } from './types.ts'

// 摆放钉值、URL 编码与恢复容差共用：摆放即记录值
export const COORD_DECIMALS = 2

const COORD_SCALE = 10 ** COORD_DECIMALS

export const snapCoord = (v: number) => Math.round(v * COORD_SCALE) / COORD_SCALE

const num = (v: number) =>
  snapCoord(v)
    .toFixed(COORD_DECIMALS)
    .replace(/\.?0+$/, '')

// "x,y,k" 以 `_` 相连：逗号与下划线在 query 内都无需转义
export const sourceItem: UrlStateListCodec<SourcePlacement> = {
  encode(s) {
    return `${num(s.x)},${num(s.y)},${s.kind === 'hot' ? 'h' : 'c'}`
  },
  decode(raw) {
    const parts = raw.split(',')
    if (parts.length !== 3 || parts.some((p) => p === '')) return null
    const x = Number(parts[0])
    const y = Number(parts[1])
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null
    const kind = parts[2] === 'h' ? 'hot' : parts[2] === 'c' ? 'cold' : null
    return kind ? { x, y, kind } : null
  },
}

export type AppView = 'title' | 'dev' | 'storage' | 'about' | 'rank'

// 先按 slug 判为内置关卡，否则按 base64url 解出内联 JSON；损坏载荷一律为 null
export type LvValue = { id: string } | { json: string } | null

// 限制恶意 URL 能驱动的解析与烘焙量
const LV_RAW_MAX = 16_000

export const lvCodec: UrlStateCodec<LvValue> = {
  encode(v) {
    if (v === null) return ''
    if ('id' in v) return v.id
    return toBase64Url(new TextEncoder().encode(v.json))
  },
  decode(raw) {
    if (raw === null || raw === '') return null
    if (ID_PATTERN.test(raw)) return { id: raw }
    if (raw.length > LV_RAW_MAX) return null
    try {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(fromBase64Url(raw))
      return text === '' ? null : { json: text }
    } catch {
      return null
    }
  },
}

const sCodec = codecs.list<SourcePlacement>([], sourceItem, '_')

export const urlState = new UrlState({
  lv: lvCodec,
  s: sCodec,
  v: codecs.enum<AppView>('title', ['dev', 'storage', 'about', 'rank']),
  dev: codecs.bool(false),
})

export function encodeStateCode(): string {
  const lv = lvCodec.encode(urlState.get('lv'))
  if (!lv) return ''
  const s = sCodec.encode(urlState.get('s'))
  return s ? `${lv}:${s}` : lv
}

export function stateQuery(): string {
  const lv = lvCodec.encode(urlState.get('lv'))
  if (!lv) return ''
  const s = sCodec.encode(urlState.get('s'))
  return s ? `lv=${lv}&s=${s}` : `lv=${lv}`
}

export interface StateCode {
  lv: LvValue
  sources: SourcePlacement[]
}

// 容忍聊天软件插入的空白；非空却解不出任何源则判为坏码，不静默给出空摆法
export function decodeStateCode(raw: string): StateCode | null {
  const text = raw.replace(/\s+/g, '')
  if (!text) return null
  const sep = text.indexOf(':')
  const lv = lvCodec.decode(sep < 0 ? text : text.slice(0, sep))
  if (!lv) return null
  const sRaw = sep < 0 ? '' : text.slice(sep + 1)
  const sources = sCodec.decode(sRaw)
  if (sRaw && sources.length === 0) return null
  return { lv, sources }
}
