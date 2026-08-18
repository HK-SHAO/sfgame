// Toy 云同步编排：启动拉云档合并本地、新纪录时上报榜单 + 推云档。
// 全部 fire-and-forget：SDK 缺失/未登录/网络失败经 toyCall 静默落 null，
// 游戏主流程从不 await 平台（拉档合并发生在首屏渲染前也无感知）。

import { BUILTIN_LEVEL_HASHES } from '../game/levels.ts'
import { progress } from '../game/progress.ts'
import { CLOUD_PROGRESS_KEY, parseCloudProgress, serializeCloudProgress } from './cloud.ts'
import { builtinTotals, eligibleScores } from './rank.ts'
import { isToyHost, toyCall } from './sdk.ts'

// 拉云档并合入本地（只接受改进）
export async function pullCloudProgress(): Promise<void> {
  if (!isToyHost()) return
  const data = await toyCall((t) => t.getCloudStorage([CLOUD_PROGRESS_KEY]))
  const raw = data?.[CLOUD_PROGRESS_KEY]
  if (typeof raw !== 'string') return
  const entries = parseCloudProgress(raw)
  if (!entries) return
  progress.merge(entries)
}

// 推本地全量内置进度覆盖云端（upsert）。只在本地发生新纪录后调用，
// 本地恒为「合并后最新」，整体覆盖即收敛，无需逐条比较。
// 已知取舍：多设备同时在线互刷纪录时全量覆盖有丢档窗口（last-writer-wins），
// 不加推前重拉——窗口收窄不根除，榜单成绩经 submitScore 独立留存且下条纪录自愈
export function pushCloudProgress(): void {
  if (!isToyHost()) return
  const payload = serializeCloudProgress(progress.snapshot(), BUILTIN_LEVEL_HASHES)
  void toyCall((t) => t.setCloudStorage({ [CLOUD_PROGRESS_KEY]: payload }))
}

// 新纪录时刻的唯一上报口：够格的榜全报（服务端只留历史最高，多报无副作用）+ 同步云档。
// submitScore 首次会弹平台确认，故只在新纪录时触发，不重复打扰
export function onNewRecord(): void {
  if (!isToyHost()) return
  const totals = builtinTotals((h) => progress.best(h)?.total)
  for (const { board, score } of eligibleScores(totals)) {
    void toyCall((t) => t.submitScore({ board, score }))
  }
  pushCloudProgress()
}
