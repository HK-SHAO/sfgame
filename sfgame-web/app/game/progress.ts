import { name } from '../../package.json'
import { BUILTIN_LEVEL_IDS } from './levels.ts'
import { ALL_STARS } from './stars.ts'
import { decodeGhost, encodeGhost, type GhostPath } from './ghost.ts'

export const STORAGE_KEY = `${name}.progress.v3`
const GHOST_PREFIX = `${name}.ghost.`

// 自制关卡条目上限：超出修剪最旧，长期试作不撑爆 localStorage 配额
const INLINE_MAX = 50

export interface ScoreEntry {
  time: number
  extra: number
  total: number
  stars: number
  at: number
}

export interface KeyValueStore {
  get(key: string): string | null
  set(key: string, value: string): void
  remove(key: string): void
}

export interface RecordOutcome {
  best: boolean
  gained: number
}

export type SyncedEntry = Pick<ScoreEntry, 'time' | 'extra' | 'stars'>

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

function toEntry(raw: unknown, at?: number): ScoreEntry | null {
  if (!raw || typeof raw !== 'object') return null
  const e = raw as Record<string, unknown>
  const when = at ?? e.at
  // 负值会永久挡住新纪录，一律视为损坏
  if (!finite(e.time) || e.time < 0 || !finite(e.extra) || e.extra < 0 || !finite(when)) return null
  if (!Number.isInteger(e.stars) || (e.stars as number) < 1 || (e.stars as number) > ALL_STARS) return null
  return { time: e.time, extra: e.extra, total: e.time + e.extra, stars: e.stars as number, at: when }
}

function parse(raw: string | null): Record<string, ScoreEntry> {
  const out: Record<string, ScoreEntry> = {}
  if (!raw) return out
  try {
    const levels = (JSON.parse(raw) as { levels?: unknown } | null)?.levels
    if (!levels || typeof levels !== 'object') return out
    for (const [k, v] of Object.entries(levels)) {
      const e = toEntry(v)
      if (e) out[k] = e
    }
  } catch {
    return {}
  }
  return out
}

export class PlayerProgress {
  private store: KeyValueStore
  private levels: Record<string, ScoreEntry>
  private listeners = new Set<() => void>()

  constructor(store: KeyValueStore) {
    this.store = store
    this.levels = parse(store.get(STORAGE_KEY))
  }

  record(
    key: string,
    run: { time: number; extra: number; stars: number; at?: number },
    ghost?: GhostPath,
  ): RecordOutcome {
    const e = toEntry(run, run.at ?? Date.now())
    if (!e) return { best: false, gained: 0 }
    const prev = this.levels[key]
    const gained = e.stars & ~(prev?.stars ?? 0)
    const best = !prev || e.total < prev.total
    if (!best && gained === 0) return { best, gained }
    this.absorb(key, e)
    if (best && ghost && ghost.length > 0) this.store.set(GHOST_PREFIX + key, encodeGhost(ghost))
    this.trimInline()
    this.commit()
    return { best, gained }
  }

  // 耗时取小、星取并集
  merge(entries: Readonly<Record<string, SyncedEntry>>): boolean {
    let changed = false
    for (const [key, raw] of Object.entries(entries)) {
      const e = toEntry(raw, Date.now())
      const prev = this.levels[key]
      if (!e || (prev && prev.total <= e.total && (e.stars & ~prev.stars) === 0)) continue
      this.absorb(key, e)
      changed = true
    }
    if (changed) this.commit()
    return changed
  }

  private absorb(key: string, e: ScoreEntry) {
    const prev = this.levels[key]
    const stars = e.stars | (prev?.stars ?? 0)
    this.levels[key] = prev && prev.total <= e.total ? { ...prev, stars } : { ...e, stars }
  }

  snapshot(): Readonly<Record<string, ScoreEntry>> {
    return this.levels
  }

  best(key: string): ScoreEntry | undefined {
    return this.levels[key]
  }

  completed(key: string): boolean {
    return this.levels[key] !== undefined
  }

  ghost(key: string): GhostPath | null {
    const raw = this.store.get(GHOST_PREFIX + key)
    return raw ? decodeGhost(raw) : null
  }

  subscribe(cb: () => void): () => void {
    this.listeners.add(cb)
    return () => this.listeners.delete(cb)
  }

  private commit() {
    this.store.set(STORAGE_KEY, JSON.stringify({ levels: this.levels }))
    for (const cb of this.listeners) cb()
  }

  private trimInline() {
    const inline = Object.keys(this.levels).filter((k) => !BUILTIN_LEVEL_IDS.has(k))
    if (inline.length <= INLINE_MAX) return
    inline.sort((a, b) => this.levels[a].at - this.levels[b].at)
    for (const k of inline.slice(0, inline.length - INLINE_MAX)) {
      delete this.levels[k]
      this.store.remove(GHOST_PREFIX + k)
    }
  }
}

const browserStore: KeyValueStore = {
  get(key) {
    try {
      return typeof localStorage === 'undefined' ? null : localStorage.getItem(key)
    } catch {
      return null
    }
  },
  set(key, value) {
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(key, value)
    } catch {}
  },
  remove(key) {
    try {
      if (typeof localStorage !== 'undefined') localStorage.removeItem(key)
    } catch {}
  },
}

export const progress = new PlayerProgress(browserStore)
