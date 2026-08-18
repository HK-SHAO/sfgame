import { fromBase64Url, toBase64Url } from '../core/base64.ts'
import { UrlState, codecs, type UrlStateCodec, type UrlStateListCodec } from '../core/url-state.ts'
import { ID_PATTERN } from './level-validate.ts'
import type { SourcePlacement } from './types.ts'

// 坐标 1 位小数，整数去掉尾部 .0（20.0 → 20）
export const num = (v: number) => {
  const s = v.toFixed(1)
  return s.endsWith('.0') ? s.slice(0, -2) : s
}

// sources 列表项 "x-y-k"（k: h/c）；`-` 与 `_` 均为 URL 免编码字符，全程零百分号转义
export const sourceItem: UrlStateListCodec<SourcePlacement> = {
  encode(s) {
    return `${num(s.x)}-${num(s.y)}-${s.kind === 'hot' ? 'h' : 'c'}`
  },
  decode(raw) {
    const [xs, ys, ks] = raw.split('-')
    const x = Number(xs)
    const y = Number(ys)
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null
    const kind = ks === 'h' ? 'hot' : ks === 'c' ? 'cold' : null
    return kind ? { x, y, kind } : null
  },
}

export type AppView = 'title' | 'dev' | 'storage' | 'about' | 'rank'

// lv 双形态：{ id } = 内置关卡 slug（URL 直传零转义）；{ json } = 内联关卡文本（base64url，编辑器压入）。
// 判别 = 先 slug 后 JSON 的 fallback：slug 字符集（小写字母/数字/连字符）先验命中即归属内置，
// 其余再试 base64 解码——损坏载荷（非法字符/坏填充/非 UTF-8）一律落 null 由调用方净化
export type LvValue = { id: string } | { json: string } | null

// 内联关卡载荷上限（b64url 字符）：合法关卡 ~1KB，16KB 留足编辑器余量；
// 超限落 null（防超长输入进入 JSON 解析与烘焙——恶意 URL 借此驱动无界工作量）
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
      // fatal: 非法 UTF-8（损坏的 base64 输入）抛错回落 null，而非产出替换符垃圾串
      const text = new TextDecoder('utf-8', { fatal: true }).decode(fromBase64Url(raw))
      return text === '' ? null : { json: text }
    } catch {
      return null
    }
  },
}

export const urlState = new UrlState({
  lv: lvCodec,
  // s = sources 摆法（1 字符：分享 URL 短）
  s: codecs.list<SourcePlacement>([], sourceItem, '_'),
  v: codecs.enum<AppView>('title', ['dev', 'storage', 'about', 'rank']),
  dev: codecs.bool(false),
})

// 关卡码：Toy iframe 内 URL 不可见/不可改，状态改以文本码形态分享与回填。
// 编码与 URL 参数逐位同源（lv/s codec 直出），无第二套语义
export function encodeStateCode(): string {
  const lv = lvCodec.encode(urlState.get('lv'))
  if (!lv) return ''
  const sources = urlState.get('s')
  return sources.length > 0 ? `lv=${lv}&s=${sources.map((p) => sourceItem.encode(p)).join('_')}` : `lv=${lv}`
}

export interface StateCode {
  lv: LvValue
  sources: SourcePlacement[]
}

// 宽容解析：可带 ?/ 空白，分隔符 & 与空白均可；lv 必填，s 缺省即空摆法
export function decodeStateCode(raw: string): StateCode | null {
  const parts = raw.trim().replace(/^\?/, '').split(/[&\s]+/).filter((p) => p !== '')
  let lv: LvValue = null
  let sources: SourcePlacement[] = []
  for (const part of parts) {
    const eq = part.indexOf('=')
    if (eq <= 0) return null
    const key = part.slice(0, eq)
    const value = part.slice(eq + 1)
    if (key === 'lv') lv = lvCodec.decode(value)
    else if (key === 's') sources = sCodec.decode(value)
    else return null
    if (key === 'lv' && lv === null) return null
  }
  return lv ? { lv, sources } : null
}

const sCodec = codecs.list<SourcePlacement>([], sourceItem, '_')
