// 仅描述本项目调用的宿主接口，运行时由平台提供。
declare namespace ToySDK {
  interface Profile {
    nickname: string
    avatar: string
  }

  interface RankItem extends Profile {
    rank: number
    score: number
  }

  interface MyRankResp {
    ranked: boolean
    rank: number
    score: number
  }

  interface Board {
    board: number
    period: 'all' | 'month' | 'week' | 'day'
  }

  interface Result<T> {
    status: string
    data?: T
  }

  interface Batch<T> {
    status: string
    items: T[]
  }

  interface Action {
    status: string
    liked?: boolean
    coinCount?: number
    favorited?: boolean
  }

  interface Toy {
    getCloudStorage(keys: string[]): Promise<Record<string, string>>
    setCloudStorage(values: Record<string, string>): Promise<void>
    submitScore(entry: { board: number; score: number }): Promise<unknown>
    getRankList(filter: Board & { limit: number }): Promise<RankItem[]>
    getMyRank(filter: Board): Promise<MyRankResp>
    getUserProfile(): Promise<Profile>
    getAuthorProfile(): Promise<Result<Profile>>
    getAuthorVideos(request: { videos: { bvid: string }[] }): Promise<Batch<Result<{ aid: number }>>>
    getAuthorRelation(): Promise<Result<{ isFollowing: boolean }>>
    getVideoUserActions(request: { aids: number[] }): Promise<Batch<Action>>
    navigate(target: { type: 'space' | 'video'; id: string }): Promise<void>
    isSupport(feature: 'share'): Promise<boolean>
    share(link: { path: string }): Promise<void>
    getQrCode(link: { path: string; size: number }): Promise<{ base64: string }>
  }
}

interface Window {
  toy?: ToySDK.Toy
}
