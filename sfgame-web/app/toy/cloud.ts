// Toy 云存档进度载荷的序列化/反序列化（纯逻辑可无头测试）。
// 只同步内置关卡（内联 DIY 属本机实验内容，且键对端无意义）；
// v2 载荷键 = 内置关卡 id（与本地 progress 同口径），格式 `id:time:extra` 逗号连接，
// 25 关满载 ~560B，远低于 value 1024B 上限。旧 v1 载荷键 = 全字段 hash，parse 时经迁移转 id。

import type { ScoreEntry } from '../game/progress.ts'
import { BUILTIN_LEVEL_IDS } from '../game/levels.ts'
import { LEGACY_HASH_TO_ID } from '../game/level-migration.ts'

export const CLOUD_PROGRESS_KEY = 'progress-v2'
// 旧 v1 云档 key（载荷为全字段 hash 键）：拉档时一并读取，经 migrateCloudKeys 迁移到 id
export const LEGACY_CLOUD_PROGRESS_KEY = 'progress-v1'

export const CLOUD_VALUE_MAX = 1024

const round1 = (v: number) => Math.round(v * 10) / 10

export function serializeCloudProgress(
  snapshot: Readonly<Record<string, Readonly<ScoreEntry>>>,
  builtin: ReadonlySet<string>,
): string {
  const items: string[] = []
  for (const [id, e] of Object.entries(snapshot)) {
    if (!builtin.has(id)) continue
    items.push(`${id}:${round1(e.time)}:${round1(e.extra)}`)
  }
  return items.join(',')
}

// 载荷键 = 内置 id 或旧全字段 hash（小写/数字/连字符），非法条目任一即整体拒绝（宁可不同步不写坏本地）
const KEY_RE = /^[a-z0-9-]{1,32}$/

export function parseCloudProgress(raw: string): Record<string, { time: number; extra: number }> | null {
  if (raw === '') return {}
  const out: Record<string, { time: number; extra: number }> = {}
  for (const item of raw.split(',')) {
    const [key, ts, es] = item.split(':')
    if (!key || !KEY_RE.test(key)) return null
    const time = Number(ts)
    const extra = Number(es)
    if (!Number.isFinite(time) || time < 0 || !Number.isFinite(extra) || extra < 0) return null
    out[key] = { time, extra }
  }
  return out
}

// 云档键归一化到内置 id 键：内置 id 原样收；旧 v1 全字段 hash → id；非内置（DIY/未知）键剔除。
// 返回以 id 为键、仅含内置关卡的条目，供 progress.merge 消费
export function migrateCloudKeys(
  entries: Readonly<Record<string, { time: number; extra: number }>>,
): Record<string, { time: number; extra: number }> {
  const out: Record<string, { time: number; extra: number }> = {}
  for (const [key, e] of Object.entries(entries)) {
    if (BUILTIN_LEVEL_IDS.has(key)) {
      out[key] = e
      continue
    }
    const id = LEGACY_HASH_TO_ID[key]
    if (id === undefined) continue
    out[id] = e
  }
  return out
}

// 积分解锁云档：只同步内置关卡 id 列表（DIY 属本机实验，无同步意义）。
// 载荷 = 内置 id 逗号连接（满载 25 关 ~100B，远低于 1KB 上限）；
// 解锁单调不回退（UnlockStore.tryAdd 一旦 add 永不移除），合并取并集即安全幂等。
export const UNLOCKS_CLOUD_KEY = 'unlocks-v1'

// 载荷键 = 内置关卡 id（小写/数字/连字符），非法条目任一即整体拒绝（宁可不同步不写坏本地）
const UNLOCK_ID_RE = /^[a-z0-9-]{1,32}$/

export function serializeUnlocks(ids: Iterable<string>, builtin: ReadonlySet<string>): string {
  const items: string[] = []
  for (const id of ids) {
    if (builtin.has(id)) items.push(id)
  }
  return items.join(',')
}

export function parseUnlocks(raw: string, builtin: ReadonlySet<string>): Set<string> | null {
  if (raw === '') return new Set()
  const out = new Set<string>()
  for (const id of raw.split(',')) {
    if (!UNLOCK_ID_RE.test(id) || !builtin.has(id)) return null
    out.add(id)
  }
  return out
}
