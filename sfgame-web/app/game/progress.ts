import { name } from '../../package.json'
import { BUILTIN_LEVEL_HASHES } from './levels.ts'

// localStorage 进度载荷带版本（.progress.v1）：解析容错，损坏/未知版本 → 空进度绝不抛错；
// 键前缀跟随 package.json name（存储管理页据此识别，勿改）。
// 键 = 关卡内容 hash（levels.ts levelHash）：关卡改版即失效，内联 DIY 关卡互不串号。
// 只记最佳过关耗时（不记解摆法），新纪录覆盖旧值
const PROGRESS_VERSION = 1

// 内联条目上限（内置 20 关之外）：超出修剪最旧，长期 dev 使用不撑爆 5MB 配额
const INLINE_MAX = 50

export const STORAGE_KEY = `${name}.progress.v${PROGRESS_VERSION}`

export interface ScoreEntry {
  time: number
  extra: number
  total: number
  at: number
}

export interface ProgressStorage {
  get(): string | null
  set(raw: string): void
}

interface ProgressJson {
  v: typeof PROGRESS_VERSION
  levels: Record<string, ScoreEntry>
}

function parseEntry(raw: unknown): ScoreEntry | null {
  if (!raw || typeof raw !== 'object') return null
  const e = raw as Record<string, unknown>
  const time = Number(e.time)
  const extra = Number(e.extra)
  const at = Number(e.at)
  // 非负语义：负 total 条目会让 record 的 `prev.total <= full.total` 永久拒绝新纪录并显示负耗时
  if (!Number.isFinite(time) || time < 0 || !Number.isFinite(extra) || extra < 0 || !Number.isFinite(at)) return null
  return { time, extra, total: time + extra, at }
}

function parseProgress(raw: string | null): ProgressJson {
  const empty: ProgressJson = { v: PROGRESS_VERSION, levels: {} }
  if (!raw) return empty
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    return empty
  }
  if (!data || typeof data !== 'object') return empty
  const d = data as { v?: unknown; levels?: unknown }
  if (d.v !== PROGRESS_VERSION || !d.levels || typeof d.levels !== 'object') return empty
  const levels: Record<string, ScoreEntry> = {}
  for (const [id, rawEntry] of Object.entries(d.levels as Record<string, unknown>)) {
    // 兼容旧版数组载荷（v1 曾存 top3 列表）：取最优一条，多余字段（sources 等）忽略
    const list = Array.isArray(rawEntry) ? rawEntry : [rawEntry]
    let best: ScoreEntry | null = null
    for (const e of list) {
      const parsed = parseEntry(e)
      if (parsed && (!best || parsed.total < best.total)) best = parsed
    }
    if (best) levels[id] = best
  }
  return { v: PROGRESS_VERSION, levels }
}

export function createBrowserStorage(): ProgressStorage {
  return {
    get() {
      try {
        return typeof localStorage === 'undefined' ? null : localStorage.getItem(STORAGE_KEY)
      } catch {
        return null
      }
    },
    set(raw) {
      try {
        if (typeof localStorage !== 'undefined') localStorage.setItem(STORAGE_KEY, raw)
      } catch {
        // 隐私模式/存储禁用：静默降级，进度仅本次会话有效
      }
    },
  }
}

export class PlayerProgress {
  private storage: ProgressStorage
  private data: ProgressJson
  private listeners = new Set<() => void>()

  constructor(storage: ProgressStorage) {
    this.storage = storage
    this.data = parseProgress(storage.get())
  }

  // 新纪录返回 0（rank 语义，win 面板"新纪录"判定），否则 -1
  record(levelHash: string, entry: Omit<ScoreEntry, 'total' | 'at'> & { at?: number }): number {
    const full: ScoreEntry = { ...entry, total: entry.time + entry.extra, at: entry.at ?? Date.now() }
    const prev = this.data.levels[levelHash]
    if (prev && prev.total <= full.total) return -1
    this.data.levels[levelHash] = full
    this.trimInline()
    this.commit()
    return 0
  }

  // 云档合并：只接受 total 更小的条目（慢的不覆盖快的）。返回是否有改进落入本地
  merge(entries: Readonly<Record<string, { time: number; extra: number }>>): boolean {
    let changed = false
    for (const [hash, e] of Object.entries(entries)) {
      if (!Number.isFinite(e.time) || e.time < 0 || !Number.isFinite(e.extra) || e.extra < 0) continue
      const total = e.time + e.extra
      const prev = this.data.levels[hash]
      if (prev && prev.total <= total) continue
      this.data.levels[hash] = { time: e.time, extra: e.extra, total, at: Date.now() }
      changed = true
    }
    if (changed) this.commit()
    return changed
  }

  // 只读快照（标题屏进度/云存档序列化消费）；调用方不得改写
  snapshot(): Readonly<Record<string, ScoreEntry>> {
    return this.data.levels
  }

  subscribe(cb: () => void): () => void {
    this.listeners.add(cb)
    return () => this.listeners.delete(cb)
  }

  private commit() {
    this.storage.set(JSON.stringify(this.data))
    for (const cb of this.listeners) cb()
  }

  // 内联 DIY 关卡条目无上限会撑爆 localStorage 配额：超限按写入时间修剪最旧的非内置条目（内置进度永不动）
  private trimInline() {
    const inline = Object.keys(this.data.levels).filter((k) => !BUILTIN_LEVEL_HASHES.has(k))
    if (inline.length <= INLINE_MAX) return
    inline.sort((a, b) => this.data.levels[a].at - this.data.levels[b].at)
    for (const k of inline.slice(0, inline.length - INLINE_MAX)) delete this.data.levels[k]
  }

  best(levelHash: string): ScoreEntry | undefined {
    return this.data.levels[levelHash]
  }

  completed(levelHash: string): boolean {
    return this.data.levels[levelHash] !== undefined
  }
}

export const progress = new PlayerProgress(createBrowserStorage())
