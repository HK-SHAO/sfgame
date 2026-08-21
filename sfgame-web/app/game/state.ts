import { fromBase64Url, toBase64Url } from '../core/base64.ts'
import { UrlState, codecs, type UrlStateCodec, type UrlStateListCodec } from '../core/url-state.ts'
import { ID_PATTERN } from './level-validate.ts'
import type { SourcePlacement } from './types.ts'

// 坐标记录精度唯一控制常量（小数位数）：摆放钉值、URL/关卡码编码、恢复匹配容差均由它派生——摆放即记录值
export const COORD_DECIMALS = 2

const COORD_SCALE = 10 ** COORD_DECIMALS

export const snapCoord = (v: number) => Math.round(v * COORD_SCALE) / COORD_SCALE

// 尾部零省略（20.00 → 20、20.30 → 20.3）：输入恒为 toFixed 产物，必含小数点
const num = (v: number) => snapCoord(v).toFixed(COORD_DECIMALS).replace(/\.?0+$/, '')

// sources 列表项 "x,y,k"（k: h/c）：项内逗号、项间 `_`，与负号/小数点零冲突；
// `,` `_` 在 query 内均合法原样字符（逗号还原见 url-state 的 buildUrl），全程零百分号转义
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

// s = sources 摆法：URL 参数与关卡码共用同一 list codec（项间 `_`）
const sCodec = codecs.list<SourcePlacement>([], sourceItem, '_')

export const urlState = new UrlState({
  lv: lvCodec,
  s: sCodec,
  v: codecs.enum<AppView>('title', ['dev', 'storage', 'about', 'rank']),
  dev: codecs.bool(false),
})

// 关卡码：Toy iframe 内 URL 不可见/不可改，状态以文本码分享与回填。
// 单 token 形态 `<lv>[:<s>]`，与 URL 参数同一套 codec 直出，无第二套语义
export function encodeStateCode(): string {
  const lv = lvCodec.encode(urlState.get('lv'))
  if (!lv) return ''
  const s = sCodec.encode(urlState.get('s'))
  return s ? `${lv}:${s}` : lv
}

// 当前状态的 URL query 形态（lv=…&s=…，不含 v/dev 等视图参数）：
// Toy getQrCode 只能编码本 Toy 内页面 + query，扫码端经深链直达同一状态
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

// 宽容于传输而非宽容于语义：剥空白（聊天换行/空格）；s 段非空却解析不出任何项判为坏码，
// 避免静默落「空摆法」误导玩家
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
