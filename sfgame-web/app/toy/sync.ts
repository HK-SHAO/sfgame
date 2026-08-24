// Toy 云同步编排：启动拉云档合并本地、新纪录时上报榜单 + 推云档。
// 全部 fire-and-forget：SDK 缺失/未登录/网络失败经 toyCall 静默落 null，
// 游戏主流程从不 await 平台（拉档合并发生在首屏渲染前也无感知）。

import { BUILTIN_LEVEL_IDS } from '../game/levels.ts'
import { progress } from '../game/progress.ts'
import { commitCloudUnlocks, unlocks } from './unlock.ts'
import {
  CLOUD_PROGRESS_KEY,
  LEGACY_CLOUD_PROGRESS_KEY,
  migrateCloudKeys,
  parseCloudProgress,
  parseUnlocks,
  serializeCloudProgress,
  serializeUnlocks,
  UNLOCKS_CLOUD_KEY,
} from './cloud.ts'
import { builtinTotals, eligibleScores } from './rank.ts'
import { isToyHost, toyCall } from './sdk.ts'

// 拉云档并合入本地（只接受改进）。读 v2（id 键）与旧 v1（hash 键，迁移到 id）两档，
// 兼容老玩家升级前的云档速度记录——本地进度迁移保住通关数，云档速度记录经此保留
export async function pullCloudProgress(): Promise<void> {
  if (!isToyHost()) return
  const data = await toyCall((t) => t.getCloudStorage([CLOUD_PROGRESS_KEY, LEGACY_CLOUD_PROGRESS_KEY]))
  const v2 = data?.[CLOUD_PROGRESS_KEY]
  const v1 = data?.[LEGACY_CLOUD_PROGRESS_KEY]
  if (typeof v2 === 'string') {
    const entries = parseCloudProgress(v2)
    if (entries) progress.merge(entries)
  }
  if (typeof v1 === 'string') {
    const entries = parseCloudProgress(v1)
    if (entries) progress.merge(migrateCloudKeys(entries))
  }
}

// 推本地全量内置进度覆盖云端（upsert）。只在本地发生新纪录后调用，
// 本地恒为「合并后最新」，整体覆盖即收敛，无需逐条比较。
// 已知取舍：多设备同时在线互刷纪录时全量覆盖有丢档窗口（last-writer-wins），
// 不加推前重拉——窗口收窄不根除，榜单成绩经 submitScore 独立留存且下条纪录自愈
function pushCloudProgress(): void {
  if (!isToyHost()) return
  const payload = serializeCloudProgress(progress.snapshot(), BUILTIN_LEVEL_IDS)
  void toyCall((t) => t.setCloudStorage({ [CLOUD_PROGRESS_KEY]: payload }))
}

// 新纪录时刻的唯一上报口：够格的榜全报（服务端只留历史最高，多报无副作用）+ 同步云档。
// submitScore 首次会弹平台确认，故只在新纪录时触发，不重复打扰
export function onNewRecord(): void {
  if (!isToyHost()) return
  const totals = builtinTotals((id) => progress.best(id)?.total)
  for (const { board, score } of eligibleScores(totals)) {
    void toyCall((t) => t.submitScore({ board, score }))
  }
  pushCloudProgress()
}

// 拉积分解锁云档并入本地（取并集——解锁单调不回退，并集安全幂等）。
// 并集需落盘本地，否则每次会话重复合并；与 pullCloudProgress 同容错（损坏整体拒绝）
export async function pullUnlocks(): Promise<void> {
  if (!isToyHost()) return
  const data = await toyCall((t) => t.getCloudStorage([UNLOCKS_CLOUD_KEY]))
  const raw = data?.[UNLOCKS_CLOUD_KEY]
  if (typeof raw !== 'string') return
  const ids = parseUnlocks(raw, BUILTIN_LEVEL_IDS)
  if (!ids) return
  let changed = false
  for (const id of ids) {
    if (unlocks.addFromCloud(id)) changed = true
  }
  if (changed) commitCloudUnlocks()
}

// 推本地全量积分解锁覆盖云端（unlocks 载荷极小，全量覆盖即收敛）
export function pushUnlocks(): void {
  if (!isToyHost()) return
  const payload = serializeUnlocks(unlocks.snapshot(), BUILTIN_LEVEL_IDS)
  void toyCall((t) => t.setCloudStorage({ [UNLOCKS_CLOUD_KEY]: payload }))
}
