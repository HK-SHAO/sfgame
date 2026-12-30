import { expect, test } from 'vite-plus/test'
import { Governor, TIERS } from '../app/core/governor.ts'

const feed = (g: Governor, ms: number, n: number) => {
  let drops = 0
  for (let i = 0; i < n; i++) if (g.record(ms)) drops++
  return drops
}

test('持续低帧率逐档下降，到底后停住', () => {
  const g = new Governor()
  for (let i = 1; i < TIERS.length; i++) while (g.level < i) g.record(100 - i * 12)
  expect(g.quality).toBe(TIERS[TIERS.length - 1])
  expect(feed(g, 50, 1000)).toBe(0)
})

test('帧率被系统锁住（降档无改善）：退回原画质并停止治理', () => {
  const g = new Governor()
  expect(feed(g, 33.3, 3000)).toBe(3)
  expect(g.level).toBe(0)
})

test('流畅与偶发卡顿都不降档', () => {
  const g = new Governor()
  expect(feed(g, 16.7, 1000)).toBe(0)
  for (let i = 0; i < 1000; i++) expect(g.record(i % 4 === 0 ? 40 : 16.7)).toBe(false)
  expect(g.level).toBe(0)
})

test('切后台的超长帧不计入；换关后有稳定期', () => {
  const g = new Governor()
  expect(feed(g, 5000, 500)).toBe(0)
  feed(g, 40, 60)
  g.ease()
  expect(feed(g, 40, 100)).toBe(0)
})

test('档位单调：像素比与草量逐档不增', () => {
  for (let i = 1; i < TIERS.length; i++) {
    expect(TIERS[i].dpr).toBeLessThanOrEqual(TIERS[i - 1].dpr)
    expect(TIERS[i].grass).toBeLessThanOrEqual(TIERS[i - 1].grass)
  }
})
