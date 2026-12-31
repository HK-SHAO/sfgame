import { afterEach, expect, test, vi } from 'vite-plus/test'
import { watchContainer, watchPlayerAudio } from '../app/toy/container.ts'
import { leaderboardReader, readLeaderboard } from '../app/toy/leaderboard.ts'
import { albumSupport, qrImage, saveCode } from '../app/toy/sharing.ts'
import { toyCommand, toyQuery } from '../app/toy/sdk.ts'
import { eligibleScores, formatBoardScore } from '../app/toy/rank.ts'

function host(toy: Partial<ToySDK.Toy>) {
  vi.stubGlobal('window', { location: { pathname: '/toy/sf/', search: '' }, toy })
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

test('native events supersede stale initial state and detach on teardown', async () => {
  const state: ToySDK.Container = {
    orientation: 'portrait',
    immersive: false,
    viewport: { width: 390, height: 844 },
    safeArea: { top: 54, left: 0, right: 0, bottom: 34 },
  }
  const update = vi.fn()
  const close = vi.fn()
  const off = vi.fn()
  let receive!: (s: ToySDK.Container) => void
  let finish!: (s: ToySDK.Container) => void
  const pending = new Promise<ToySDK.Container>((resolve) => {
    finish = resolve
  })
  host({
    getContainerState: () => pending,
    onContainerChange: (fn) => {
      receive = fn
      return off
    },
    onPageClose: () => off,
  })
  const observer = watchContainer(update, close)
  await Promise.resolve()
  receive({ ...state, immersive: true })
  finish(state)
  await new Promise((resolve) => setTimeout(resolve, 0))
  expect(update).toHaveBeenCalledOnce()
  expect(update.mock.calls[0][0].immersive).toBe(true)
  observer.dispose()
  receive(state)
  expect(update).toHaveBeenCalledOnce()
  expect(off).toHaveBeenCalledTimes(2)
})

test('structured host rate-limit errors retry reads only, never retry after timeout', async () => {
  vi.useFakeTimers()
  host({})
  const blocked = { type: 'http_error', code: 307044 }
  const write = vi.fn().mockRejectedValue(blocked)
  expect(await toyCommand(write)).toBeNull()
  expect(write).toHaveBeenCalledOnce()
  const read = vi.fn().mockRejectedValueOnce(blocked).mockResolvedValue('ok')
  const retry = toyQuery(read)
  await vi.advanceTimersByTimeAsync(1100)
  expect(await retry).toBe('ok')
  const slow = vi.fn().mockImplementation(() => new Promise((_, reject) => setTimeout(() => reject(blocked), 800)))
  const timeout = toyQuery(slow, 1500)
  await vi.advanceTimersByTimeAsync(2500)
  expect(await timeout).toBeNull()
  expect(slow).toHaveBeenCalledOnce()
})

const filter = { board: 1, period: 'day' } as const
const row = { score: 5, rank: 1, nickname: 'Sky', avatar: '' }

test('rank lists share pending reads, respect periods and filter malformed rows', async () => {
  const getRankInfo = vi.fn().mockResolvedValue({ list: [null, row, { ...row, score: NaN }], total: 42 })
  const getMyRank = vi.fn().mockResolvedValue({ ...row, ranked: true })
  host({ getRankInfo, getMyRank })
  const read = leaderboardReader()
  const [a, b] = await Promise.all([read(filter), read(filter)])
  expect(a).toEqual(b)
  expect(a?.items).toEqual([row])
  expect(a?.total).toBe(42)
  expect(getMyRank).toHaveBeenCalledOnce()
  await read(filter)
  await read({ ...filter, period: 'month' })
  expect(getRankInfo).toHaveBeenCalledTimes(2)
})

test('only unsupported rank metadata falls back to the old list API', async () => {
  const getRankList = vi.fn().mockResolvedValue([row])
  const getRankInfo = vi.fn().mockRejectedValueOnce({ type: 'unsupported' }).mockRejectedValueOnce({ type: 'offline' })
  host({ getRankInfo, getRankList })
  expect((await readLeaderboard(filter))?.items).toEqual([row])
  expect(await readLeaderboard(filter)).toBeNull()
  expect(getRankList).toHaveBeenCalledOnce()
})

test('the star board cannot award stars outside completed levels', () => {
  expect(eligibleScores([2, undefined, 3], 4)).toEqual([
    { board: 1, score: 2 },
    { board: 4, score: 4 },
  ])
  for (const n of [-1, 0, 1, 7, 1.5, Infinity]) expect(eligibleScores([2, 3], n)).toEqual([{ board: 1, score: 2 }])
  expect(formatBoardScore('stars', 5)).toBe('5 颗星')
})

test('QR images accept raw and prefixed base64 and only use an available album API', async () => {
  expect(qrImage('https://example.com/test')).toBeNull()
  expect(qrImage('data:text/html;base64,AAAA')).toBeNull()
  const image = qrImage('AAAA')!
  expect(qrImage(image)).toBe('data:image/png;base64,AAAA')
  const saveImageToAlbum = vi.fn().mockResolvedValue(undefined)
  const saveMediaToAlbum = vi.fn().mockResolvedValue(undefined)
  host({ isSupport: async (k) => k === 'saveImageToAlbum', saveImageToAlbum, saveMediaToAlbum })
  expect(await albumSupport()).toBe('image')
  expect(await saveCode(image, 'image')).toBe(true)
  expect(saveImageToAlbum).toHaveBeenCalledWith({ base64Data: image })
  expect(saveMediaToAlbum).not.toHaveBeenCalled()
})

test('audible host video takes precedence over music, including during startup', async () => {
  const off = vi.fn()
  const changed = vi.fn()
  let event!: (state: ToySDK.PlayerState) => void
  host({
    onPlayerChange: (fn) => {
      event = fn
      return off
    },
    getPlayerState: async () => ({ playing: false, muted: false }),
  })
  const stop = watchPlayerAudio(changed)
  await Promise.resolve()
  event({ playing: true, muted: false })
  await new Promise((resolve) => setTimeout(resolve, 0))
  expect(changed.mock.calls).toEqual([[true]])
  event({ playing: true, muted: true })
  event({ playing: false, muted: false })
  stop()
  event({ playing: true, muted: false })
  expect(changed.mock.calls).toEqual([[true], [false]])
  expect(off).toHaveBeenCalledOnce()
})
