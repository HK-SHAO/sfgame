import { locale } from '../core/locale.ts'
// SDK 只能读取互动状态，不能替玩家操作：引导 = 跳转视频页，返回后重取。
// 积分由互动状态派生，不单独持久化

import { isToyHost, toyQuery } from './sdk.ts'

export const AUTHOR_UID = '24046148'
export const AUTHOR_SPACE_URL = `https://space.bilibili.com/${AUTHOR_UID}`

export const ENGAGE_VIDEOS = [{ bvid: 'BV1RMgW6nE72' }, { bvid: 'BV1w88367EgU' }] as const

export type EngageKind = 'follow' | 'like' | 'coin' | 'favorite'

export const ENGAGE_POINT = 1

export interface EngageState {
  follow: boolean
  like: boolean
  coin: boolean
  favorite: boolean
}

export const EMPTY_ENGAGE: EngageState = { follow: false, like: false, coin: false, favorite: false }

export function engagePoints(state: EngageState): number {
  return (state.follow ? 1 : 0) + (state.like ? 1 : 0) + (state.coin ? 1 : 0) + (state.favorite ? 1 : 0)
}

export const ENGAGE_LABEL: Record<EngageKind, string> = {
  get follow() {
    return locale === 'en' ? 'Follow' : '关注'
  },
  get like() {
    return locale === 'en' ? 'Like' : '点赞'
  },
  get coin() {
    return locale === 'en' ? 'Give a coin' : '投币'
  },
  get favorite() {
    return locale === 'en' ? 'Favorite' : '收藏'
  },
}

export async function fetchEngageState(): Promise<EngageState> {
  if (!isToyHost()) return EMPTY_ENGAGE

  // getVideoUserActions 只收 aid
  const videos = await toyQuery((t) => t.getAuthorVideos({ videos: ENGAGE_VIDEOS.map((v) => ({ bvid: v.bvid })) }))
  const aids: number[] = []
  if (videos && Array.isArray(videos.items)) {
    for (const item of videos.items) {
      if (item.status === 'ok' && item.data) aids.push(item.data.aid)
    }
  }

  const [rel, acts] = await Promise.all([
    toyQuery((t) => t.getAuthorRelation()),
    aids.length > 0 ? toyQuery((t) => t.getVideoUserActions({ aids })) : Promise.resolve(null),
  ])

  const state: EngageState = { ...EMPTY_ENGAGE }
  if (rel && rel.status === 'ok' && rel.data) state.follow = rel.data.isFollowing
  if (acts && Array.isArray(acts.items)) {
    for (const item of acts.items) {
      if (item.status !== 'ok') continue
      if (item.liked) state.like = true
      if (item.coinCount && item.coinCount > 0) state.coin = true
      if (item.favorited) state.favorite = true
    }
  }
  return state
}
