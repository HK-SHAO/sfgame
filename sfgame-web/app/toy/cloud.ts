// 遇任一非法条目整体拒绝：宁可不同步，不写坏本地
import { ALL_STARS, STAR } from '../game/stars.ts'
import type { ScoreEntry, SyncedEntry } from '../game/progress.ts'

export const CLOUD_PROGRESS_KEY = 'progress-v3'
export const UNLOCKS_CLOUD_KEY = 'unlocks-v1'
// 平台单值上限；载荷全为 ASCII，长度即字节数
export const CLOUD_VALUE_MAX = 1024

const round1 = (v: number) => Math.round(v * 10) / 10

export function serializeCloudProgress(
  snapshot: Readonly<Record<string, Readonly<ScoreEntry>>>,
  builtin: ReadonlySet<string>,
): string {
  return Object.entries(snapshot)
    .filter(([id]) => builtin.has(id))
    .map(([id, e]) => `${id}:${round1(e.time)}:${round1(e.extra)}:${e.stars}`)
    .join(',')
}

export function parseCloudProgress(raw: string, builtin: ReadonlySet<string>): Record<string, SyncedEntry> | null {
  const out: Record<string, SyncedEntry> = {}
  if (raw.length > CLOUD_VALUE_MAX) return null
  if (raw === '') return out
  for (const item of raw.split(',')) {
    const parts = item.split(':')
    if (parts.length !== 4 || parts.some((p) => p === '')) return null
    const [time, extra, stars] = parts.slice(1).map(Number)
    if (![time, extra, stars].every((v) => Number.isFinite(v) && v >= 0)) return null
    if (!Number.isInteger(stars) || stars > ALL_STARS || !(stars & STAR.clear) || !Number.isFinite(time + extra))
      return null
    if (Object.hasOwn(out, parts[0])) return null
    if (builtin.has(parts[0])) out[parts[0]] = { time, extra, stars }
  }
  return out
}

// 云端只保留一位小数，读回相同的值时保留本机精度和对应的影子。
export function restorePrecision(remote: SyncedEntry, local?: ScoreEntry): SyncedEntry {
  if (local && round1(local.time) === remote.time && round1(local.extra) === remote.extra)
    return { time: local.time, extra: local.extra, stars: remote.stars }
  return remote
}

export function serializeUnlocks(ids: Iterable<string>, builtin: ReadonlySet<string>): string {
  return [...ids].filter((id) => builtin.has(id)).join(',')
}

export function parseUnlocks(raw: string, builtin: ReadonlySet<string>): Set<string> {
  return new Set(raw.split(',').filter((id) => builtin.has(id)))
}
