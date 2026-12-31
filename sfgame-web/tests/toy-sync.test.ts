import { afterEach, expect, test, vi } from 'vite-plus/test'
import { LEVELS } from '../app/game/levels.ts'
import { progress } from '../app/game/progress.ts'
import { CLOUD_PROGRESS_KEY, parseCloudProgress } from '../app/toy/cloud.ts'
import { onNewRecord, onNewStars, pullCloudProgress } from '../app/toy/sync.ts'

afterEach(() => vi.unstubAllGlobals())

test('a delayed initial read cannot be overwritten by a local win, and failed reads never write', async () => {
  const [a, b] = LEVELS.map((l) => l.id)
  const data = { [CLOUD_PROGRESS_KEY]: `${a}:10:4:3` }
  let release!: (result: typeof data) => void
  const first = new Promise<typeof data>((resolve) => {
    release = resolve
  })
  const read = vi.fn().mockReturnValueOnce(first).mockResolvedValue(data)
  const write = vi.fn().mockResolvedValue(undefined)
  vi.stubGlobal('window', {
    location: { pathname: '/toy/sf/', search: '' },
    toy: { getCloudStorage: read, setCloudStorage: write },
  })
  const load = pullCloudProgress()
  await Promise.resolve()
  await Promise.resolve()
  expect(read).toHaveBeenCalledWith([CLOUD_PROGRESS_KEY, 'unlocks-v1'])
  progress.record(b, { time: 9, extra: 0, stars: 1 })
  const save = onNewStars()
  await Promise.resolve()
  expect(write).not.toHaveBeenCalled()
  release(data)
  await Promise.all([load, save])
  expect(write).toHaveBeenCalledTimes(1)
  const payload = write.mock.calls[0][0][CLOUD_PROGRESS_KEY]
  expect(parseCloudProgress(payload, new Set([a, b]))).toEqual({
    [a]: { time: 10, extra: 4, stars: 3 },
    [b]: { time: 9, extra: 0, stars: 1 },
  })
  read.mockRejectedValueOnce(new Error('offline'))
  await onNewStars()
  expect(write).toHaveBeenCalledTimes(1)
})

test('simultaneous wins serialize submissions and star-only runs update just the star board', async () => {
  const id = LEVELS[0].id
  const current = vi
    .spyOn(progress, 'best')
    .mockImplementation((key) => (key === id ? { time: 12, extra: 0, total: 12, at: 1, stars: 1 } : undefined))
  const submitScore = vi.fn().mockResolvedValue(undefined)
  vi.stubGlobal('window', {
    location: { pathname: '/toy/sf/', search: '' },
    toy: { submitScore, getCloudStorage: async () => ({ [CLOUD_PROGRESS_KEY]: null }) },
  })
  try {
    await Promise.all([onNewRecord(true, true), onNewRecord(true, true)])
    current.mockImplementation((key) => (key === id ? { time: 12, extra: 0, total: 12, at: 1, stars: 5 } : undefined))
    await onNewRecord(false, true)
    expect(submitScore.mock.calls).toEqual([
      [{ board: 1, score: 1 }],
      [{ board: 4, score: 1 }],
      [{ board: 4, score: 2 }],
    ])
  } finally {
    current.mockRestore()
  }
})
