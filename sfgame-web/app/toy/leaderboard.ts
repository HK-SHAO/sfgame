import { SCORE_MAX, SCORE_MIN } from './rank.ts'
import { toyQuery } from './sdk.ts'

const LIMIT = 50

function valid(item: ToySDK.MyRankResp | ToySDK.RankItem) {
  return (
    item &&
    Number.isSafeInteger(item.rank) &&
    item.rank > 0 &&
    Number.isInteger(item.score) &&
    item.score >= SCORE_MIN &&
    item.score <= SCORE_MAX
  )
}

async function list(sdk: ToySDK.Toy, board: ToySDK.Board) {
  const options = { ...board, limit: LIMIT }
  if (sdk.getRankInfo) {
    try {
      return await sdk.getRankInfo(options)
    } catch (error) {
      if ((error as { type?: string } | null)?.type !== 'unsupported') throw error
    }
  }
  return { list: await sdk.getRankList(options), total: null }
}

export async function readLeaderboard(board: ToySDK.Board) {
  const info = await toyQuery((sdk) => list(sdk, board))
  if (!info || !Array.isArray(info.list)) return null
  const items = info.list.slice(0, LIMIT).filter((item) => valid(item) && typeof item.nickname === 'string')
  if (!items.length && info.list.length) return null
  const total =
    Number.isSafeInteger(info.total) && info.total !== null && info.total >= items.length ? info.total : null
  const mine = await toyQuery((sdk) => sdk.getMyRank(board))
  return { items, total, mine: mine && (mine.ranked === false || (mine.ranked === true && valid(mine))) ? mine : null }
}

// 仅在当前榜单页去重，重新打开时重新读取。失败不进缓存。
export function leaderboardReader() {
  const cache = new Map<string, ReturnType<typeof readLeaderboard>>()
  return (board: ToySDK.Board) => {
    const key = board.board + '/' + board.period
    const current = cache.get(key)
    if (current) return current
    const pending = readLeaderboard(board).then((result) => {
      if (!result) cache.delete(key)
      return result
    })
    cache.set(key, pending)
    return pending
  }
}
