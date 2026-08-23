import { name } from '../../package.json'
import { BUILTIN_LEVEL_IDS } from './levels.ts'
import { LEGACY_HASH_TO_ID } from './level-migration.ts'

// localStorage 进度载荷带版本（.progress.v2）：解析容错，损坏/未知版本 → 空进度绝不抛错。
// 键前缀跟随 package.json name（存储管理页据此识别，勿改）。
// 进度键 = 内置关卡 id（任何关卡改动都不丢进度）/ 内联 DIY 内容 hash（levels.ts progressKey）。
// 只记最佳过关耗时，新纪录覆盖旧值。
export const PROGRESS_VERSION = 2
export const STORAGE_KEY = `${name}.progress.v${PROGRESS_VERSION}`
const LEGACY_KEY = `${name}.progress.v1`

// 内联条目上限（内置关卡之外）：超出修剪最旧，长期 dev 使用不撑爆 5MB 配额
const INLINE_MAX = 50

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

// 解析某版本载荷的 levels 字典（兼容旧版数组条目取最优；损坏条目跳过）
function parseLevels(obj: Record<string, unknown> | null): Record<string, ScoreEntry> {
  const levels: Record<string, ScoreEntry> = {}
  if (!obj) return levels
  for (const [id, rawEntry] of Object.entries(obj)) {
    // 兼容旧版数组载荷（曾存 top3 列表）：取最优一条，多余字段（sources 等）忽略
    const list = Array.isArray(rawEntry) ? rawEntry : [rawEntry]
    let best: ScoreEntry | null = null
    for (const e of list) {
      const parsed = parseEntry(e)
      if (parsed && (!best || parsed.total < best.total)) best = parsed
    }
    if (best) levels[id] = best
  }
  return levels
}

function parseVersioned(raw: string | null): Record<string, ScoreEntry> | null {
  if (!raw) return null
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    return null
  }
  if (!data || typeof data !== 'object') return null
  return parseLevels((data as { levels?: unknown }).levels as Record<string, unknown> | undefined ?? null)
}

function readRaw(key: string): string | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage.getItem(key)
  } catch {
    return null
  }
}

function createBrowserStorage(): ProgressStorage {
  return {
    get() {
      return readRaw(STORAGE_KEY)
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

  constructor(storage: ProgressStorage, legacy: string | null = null) {
    this.storage = storage
    this.data = { v: PROGRESS_VERSION, levels: loadProgress(storage.get(), legacy) }
  }

  // 新纪录返回 0（rank 语义，win 面板"新纪录"判定），否则 -1。key = progressKey（内置 id / DIY hash）
  record(key: string, entry: Omit<ScoreEntry, 'total' | 'at'> & { at?: number }): number {
    const full: ScoreEntry = { ...entry, total: entry.time + entry.extra, at: entry.at ?? Date.now() }
    const prev = this.data.levels[key]
    if (prev && prev.total <= full.total) return -1
    this.data.levels[key] = full
    this.trimInline()
    this.commit()
    return 0
  }

  // 云档合并：只接受 total 更小的条目（慢的不覆盖快的）。返回是否有改进落入本地
  merge(entries: Readonly<Record<string, { time: number; extra: number }>>): boolean {
    let changed = false
    for (const [key, e] of Object.entries(entries)) {
      if (!Number.isFinite(e.time) || e.time < 0 || !Number.isFinite(e.extra) || e.extra < 0) continue
      const total = e.time + e.extra
      const prev = this.data.levels[key]
      if (prev && prev.total <= total) continue
      this.data.levels[key] = { time: e.time, extra: e.extra, total, at: Date.now() }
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

  // 内联 DIY 条目无上限会撑爆 localStorage 配额：超限按写入时间修剪最旧的非内置条目（内置进度永不动）
  private trimInline() {
    const inline = Object.keys(this.data.levels).filter((k) => !BUILTIN_LEVEL_IDS.has(k))
    if (inline.length <= INLINE_MAX) return
    inline.sort((a, b) => this.data.levels[a].at - this.data.levels[b].at)
    for (const k of inline.slice(0, inline.length - INLINE_MAX)) delete this.data.levels[k]
  }

  best(key: string): ScoreEntry | undefined {
    return this.data.levels[key]
  }

  completed(key: string): boolean {
    return this.data.levels[key] !== undefined
  }
}

// 一次性 v1→v2 迁移：读 v2（当前键）+ 读 v1（旧键），把 v1 的内置全字段 hash 键迁到关卡 id 键。
// v1 键不在 LEGACY_HASH_TO_ID 中 = DIY 旧内容（旧 hash 与内置 id 不冲突），原样保留；
// v2 已有更快记录则保留（迁移不覆盖新纪录）
function loadProgress(currentRaw: string | null, legacyRaw: string | null): Record<string, ScoreEntry> {
  const levels = parseVersioned(currentRaw) ?? {}

  const legacy = parseVersioned(legacyRaw) ?? {}
  for (const [oldHash, entry] of Object.entries(legacy)) {
    const id = LEGACY_HASH_TO_ID[oldHash]
    if (id !== undefined) {
      // 内置：旧 hash → id 键
      const prev = levels[id]
      if (prev && prev.total <= entry.total) continue
      levels[id] = entry
    } else {
      // DIY：旧内容 hash 原样保留（键语义 = 内容 hash，与 progressKey 的 DIY 分支一致）
      levels[oldHash] = entry
    }
  }
  return levels
}

// 生产单例：读当前 v2 + 旧 v1（迁移一次），迁移后 v1 键自然废弃
export const progress = new PlayerProgress(createBrowserStorage(), readRaw(LEGACY_KEY))
