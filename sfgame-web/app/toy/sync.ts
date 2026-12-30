import { BUILTIN_LEVEL_IDS } from '../game/levels.ts'
import { progress } from '../game/progress.ts'
import { commitCloudUnlocks, unlocks } from './unlock.ts'
import {
  CLOUD_PROGRESS_KEY,
  CLOUD_VALUE_MAX,
  parseCloudProgress,
  parseUnlocks,
  restorePrecision,
  serializeCloudProgress,
  serializeUnlocks,
  UNLOCKS_CLOUD_KEY,
} from './cloud.ts'
import { builtinTotals, eligibleScores } from './rank.ts'
import { isToyHost, toyCall, toyQuery } from './sdk.ts'

// 每个键单独排队。整档覆盖前先读合并，读失败时保留云端原值。
function cloudSlot(key: string, merge: (raw: string) => boolean, snapshot: () => string) {
  let pending = Promise.resolve()
  function sync(write: boolean) {
    if (!isToyHost()) return Promise.resolve()
    pending = pending
      .then(async () => {
        const data = await toyQuery((sdk) => sdk.getCloudStorage([key]))
        if (!data) return
        const raw = data[key] ?? ''
        if (typeof raw !== 'string' || raw.length > CLOUD_VALUE_MAX || !merge(raw) || !write) return
        const value = snapshot()
        if (value === raw || value.length > CLOUD_VALUE_MAX) return
        await toyCall((sdk) => sdk.setCloudStorage({ [key]: value }))
      })
      .catch(() => {})
    return pending
  }
  return { pull: () => sync(false), push: () => sync(true) }
}

const scores = cloudSlot(
  CLOUD_PROGRESS_KEY,
  (raw) => {
    const entries = parseCloudProgress(raw, BUILTIN_LEVEL_IDS)
    if (!entries) return false
    for (const [id, entry] of Object.entries(entries)) entries[id] = restorePrecision(entry, progress.best(id))
    progress.merge(entries)
    return true
  },
  () => serializeCloudProgress(progress.snapshot(), BUILTIN_LEVEL_IDS),
)

const opened = cloudSlot(
  UNLOCKS_CLOUD_KEY,
  (raw) => {
    let changed = false
    for (const id of parseUnlocks(raw, BUILTIN_LEVEL_IDS)) {
      if (unlocks.addFromCloud(id)) changed = true
    }
    if (changed) commitCloudUnlocks()
    return true
  },
  () => serializeUnlocks(unlocks.snapshot(), BUILTIN_LEVEL_IDS),
)

export const pullCloudProgress = scores.pull
export const pullUnlocks = opened.pull
export const pushUnlocks = opened.push
export const onNewStars = scores.push

// 首次会弹平台确认，故只在新纪录时上报
export function onNewRecord(): void {
  if (!isToyHost()) return
  const totals = builtinTotals((id) => progress.best(id)?.total)
  for (const { board, score } of eligibleScores(totals)) {
    void toyCall((t) => t.submitScore({ board, score }))
  }
  void scores.push()
}
