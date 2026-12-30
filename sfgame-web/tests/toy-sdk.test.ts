import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { toyQuery } from '../app/toy/sdk.ts'

afterEach(() => vi.unstubAllGlobals())

describe('平台查询', () => {
  it('宿主不应答时限时返回空，不让画面一直等', async () => {
    vi.stubGlobal('window', { location: { pathname: '/toy/sf/', search: '' }, toy: {} })
    expect(await toyQuery(() => new Promise(() => {}), 20)).toBeNull()
    expect(await toyQuery(async () => 7, 1000)).toBe(7)
    expect(await toyQuery(() => Promise.reject(new Error('307044')), 1000)).toBeNull()
  })
})
