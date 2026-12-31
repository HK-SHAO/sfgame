import { countStars } from '../game/stars.ts'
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
import { isToyHost, toyCommand, toyQuery } from './sdk.ts'

// 启动只拉一次两份存档，写入前重新读取涉及的键，避免覆盖其他设备的进度。
let pending = Promise.resolve()

function cloudSlot(key: string, merge: (raw: string) => boolean, snapshot: () => string) {
  return { key, merge, snapshot }
}

function sync(slots: ReturnType<typeof cloudSlot>[], write: boolean) {
  if (!isToyHost()) return Promise.resolve()
  pending = pending
    .then(async () => {
      const data = await toyQuery((sdk) => sdk.getCloudStorage(slots.map((s) => s.key)))
      if (!data || typeof data !== 'object' || Array.isArray(data)) return
      const patch: Record<string, string> = {}
      for (const { key, merge, snapshot } of slots) {
        const raw = Object.hasOwn(data, key) ? data[key] : ''
        if (typeof raw !== 'string' || raw.length > CLOUD_VALUE_MAX || !merge(raw) || !write) continue
        const value = snapshot()
        if (value !== raw && value.length <= CLOUD_VALUE_MAX) patch[key] = value
      }
      if (Object.keys(patch).length) await toyCommand((sdk) => sdk.setCloudStorage(patch))
    })
    .catch(() => {})
  return pending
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

export const pullCloudProgress = () => sync([scores, opened], false)
export const pushUnlocks = () => sync([opened], true)
export const onNewStars = () => sync([scores], true)

let reports = Promise.resolve()
const submitted = new Map<number, number>()

// 首次会弹平台确认，只在过关有新成绩时逐榜提交。提交与存档互不阻塞。
export function onNewRecord(best: boolean, gained: boolean) {
  if (!isToyHost()) return Promise.resolve()
  const save = onNewStars()
  const totals = builtinTotals((id) => progress.best(id)?.total)
  let stars = 0
  for (const id of BUILTIN_LEVEL_IDS) stars += countStars(progress.best(id)?.stars ?? 0)
  const scores = eligibleScores(totals, stars)
  reports = reports.then(async () => {
    for (const { board, score } of scores) {
      if (!(board === 4 ? gained : best) || (submitted.get(board) ?? -Infinity) >= score) continue
      const ok = await toyCommand(async (sdk) => {
        await sdk.submitScore({ board, score })
        return true
      }, 30000)
      if (ok) submitted.set(board, score)
      else break
    }
  })
  return Promise.all([save, reports]).then(() => {})
}
