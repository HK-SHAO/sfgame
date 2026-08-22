// 互动积分解锁：把玩家对作者的互动（关注/点赞/投币/收藏）折算成可解锁关卡的积分。
// 积分是派生值不单独持久化——互动状态由平台只读返回（是/否），已完成即永久计分，
// 天然幂等「重复不算」；积分消耗（解锁了哪几关）见 unlock.ts。
//
// SDK 只能读取互动状态、不能替玩家点赞投币，故「引导互动」= 跳转到视频/空间页让玩家操作，
// 返回后自动重取状态。getAuthorRelation / getVideoUserActions 只校验登录态、不弹确认窗，
// 端内端外行为一致——不像 getUserProfile 那样首次会弹数据确认打扰玩家。

import { isToyHost, toyCall } from './sdk.ts'

// 作者账号与引导视频（互动引导的落地目标）
export const AUTHOR_UID = '24046148'
export const AUTHOR_SPACE_URL = `https://space.bilibili.com/${AUTHOR_UID}`

export const ENGAGE_VIDEOS = [
  { bvid: 'BV1RMgW6nE72' },
  { bvid: 'BV1w88367EgU' },
] as const

export type EngageKind = 'follow' | 'like' | 'coin' | 'favorite'

// 单项互动积分：每种互动各值 1 分（投币以「是否投过」计 1 分，不按枚数累计）
export const ENGAGE_POINT = 1

export interface EngageState {
  follow: boolean
  like: boolean
  coin: boolean
  favorite: boolean
}

export const EMPTY_ENGAGE: EngageState = { follow: false, like: false, coin: false, favorite: false }

// 已完成的互动数（= 可得积分数）
export function engagePoints(state: EngageState): number {
  return (state.follow ? 1 : 0) + (state.like ? 1 : 0) + (state.coin ? 1 : 0) + (state.favorite ? 1 : 0)
}

export const ENGAGE_LABEL: Record<EngageKind, string> = {
  follow: '关注',
  like: '点赞',
  coin: '投币',
  favorite: '收藏',
}

// 拉取当前互动状态；非 Toy 宿主 / 未登录 / 环境不支持一律落空态（静默降级，不破坏游戏）
export async function fetchEngageState(): Promise<EngageState> {
  if (!isToyHost()) return EMPTY_ENGAGE

  // bvid → aid 桥接：getVideoUserActions 只收 aid，getAuthorVideos 按 bvid 回显 aid
  const videos = await toyCall((t) => t.getAuthorVideos({ videos: ENGAGE_VIDEOS.map((v) => ({ bvid: v.bvid })) }))
  const aids: number[] = []
  if (videos && videos.status !== 'unsupported' && videos.status !== 'unauthorized') {
    for (const item of videos.items) {
      if (item.status === 'ok' && item.data) aids.push(item.data.aid)
    }
  }

  const [rel, acts] = await Promise.all([
    toyCall((t) => t.getAuthorRelation()),
    aids.length > 0 ? toyCall((t) => t.getVideoUserActions({ aids })) : Promise.resolve(null),
  ])

  const state: EngageState = { ...EMPTY_ENGAGE }
  if (rel && rel.status === 'ok' && rel.data) state.follow = rel.data.isFollowing
  if (acts && acts.status !== 'unsupported' && acts.status !== 'unauthorized') {
    for (const item of acts.items) {
      if (item.status !== 'ok') continue
      // 任一引导视频命中即视为已互动（跨视频取并集：玩家可能在任意一支视频上点赞）
      if (item.liked) state.like = true
      if (item.coinCount && item.coinCount > 0) state.coin = true
      if (item.favorited) state.favorite = true
    }
  }
  return state
}
