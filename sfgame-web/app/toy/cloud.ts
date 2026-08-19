// Toy 云存档进度载荷的序列化/反序列化（纯逻辑可无头测试）。
// 只同步内置关卡（内联 DIY 属本机实验内容，且 hash 对他端无意义）；
// 格式 `hash:time:extra` 逗号连接，25 关满载 ~560B，远低于 value 1024B 上限。

import type { ScoreEntry } from '../game/progress.ts'

export const CLOUD_PROGRESS_KEY = 'progress-v1'

export const CLOUD_VALUE_MAX = 1024

const round1 = (v: number) => Math.round(v * 10) / 10

export function serializeCloudProgress(
  snapshot: Readonly<Record<string, Readonly<ScoreEntry>>>,
  builtin: ReadonlySet<string>,
): string {
  const items: string[] = []
  for (const [hash, e] of Object.entries(snapshot)) {
    if (!builtin.has(hash)) continue
    items.push(`${hash}:${round1(e.time)}:${round1(e.extra)}`)
  }
  return items.join(',')
}

// 关卡 hash = FNV base36（levels.ts），非法条目任一即整体拒绝（宁可不同步不写坏本地）
const HASH_RE = /^[a-z0-9]{1,16}$/

export function parseCloudProgress(raw: string): Record<string, { time: number; extra: number }> | null {
  if (raw === '') return {}
  const out: Record<string, { time: number; extra: number }> = {}
  for (const item of raw.split(',')) {
    const [hash, ts, es] = item.split(':')
    if (!hash || !HASH_RE.test(hash)) return null
    const time = Number(ts)
    const extra = Number(es)
    if (!Number.isFinite(time) || time < 0 || !Number.isFinite(extra) || extra < 0) return null
    out[hash] = { time, extra }
  }
  return out
}
