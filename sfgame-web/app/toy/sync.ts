// 全部不等待：平台失败不影响游戏

import { BUILTIN_LEVEL_IDS } from '../game/levels.ts'
import { progress } from '../game/progress.ts'
import { commitCloudUnlocks, unlocks } from './unlock.ts'
import {
  CLOUD_PROGRESS_KEY,
  parseCloudProgress,
  parseUnlocks,
  serializeCloudProgress,
  serializeUnlocks,
  UNLOCKS_CLOUD_KEY,
} from './cloud.ts'
import { builtinTotals, eligibleScores } from './rank.ts'
import { isToyHost, toyCall } from './sdk.ts'

export async function pullCloudProgress(): Promise<void> {
  if (!isToyHost()) return
  const data = await toyCall((t) => t.getCloudStorage([CLOUD_PROGRESS_KEY]))
  const raw = data?.[CLOUD_PROGRESS_KEY]
  if (typeof raw !== 'string') return
  const entries = parseCloudProgress(raw, BUILTIN_LEVEL_IDS)
  if (entries) progress.merge(entries)
}

// 本地恒为合并后的最新，整体覆盖即收敛；多设备同时刷新可能丢一次，下条纪录自愈
function pushCloudProgress(): void {
  if (!isToyHost()) return
  const payload = serializeCloudProgress(progress.snapshot(), BUILTIN_LEVEL_IDS)
  void toyCall((t) => t.setCloudStorage({ [CLOUD_PROGRESS_KEY]: payload }))
}

export function onNewStars(): void {
  pushCloudProgress()
}

// 首次会弹平台确认，故只在新纪录时上报
export function onNewRecord(): void {
  if (!isToyHost()) return
  const totals = builtinTotals((id) => progress.best(id)?.total)
  for (const { board, score } of eligibleScores(totals)) {
    void toyCall((t) => t.submitScore({ board, score }))
  }
  pushCloudProgress()
}

export async function pullUnlocks(): Promise<void> {
  if (!isToyHost()) return
  const data = await toyCall((t) => t.getCloudStorage([UNLOCKS_CLOUD_KEY]))
  const raw = data?.[UNLOCKS_CLOUD_KEY]
  if (typeof raw !== 'string') return
  const ids = parseUnlocks(raw, BUILTIN_LEVEL_IDS)
  let changed = false
  for (const id of ids) {
    if (unlocks.addFromCloud(id)) changed = true
  }
  if (changed) commitCloudUnlocks()
}

export function pushUnlocks(): void {
  if (!isToyHost()) return
  const payload = serializeUnlocks(unlocks.snapshot(), BUILTIN_LEVEL_IDS)
  void toyCall((t) => t.setCloudStorage({ [UNLOCKS_CLOUD_KEY]: payload }))
}
