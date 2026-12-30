import { expect, test } from 'vite-plus/test'
import { levelFromJson } from '../app/game/level-format.ts'
import { LevelSimulation } from '../app/game/simulation.ts'

function mk(w: number, h: number, sdf: string) {
  return {
    id: 'cr-place',
    name: 't',
    tagline: 't',
    win: { title: 't', text: 't' },
    world: { w, h, cell: 0.75 },
    terrain: { sdf },
    budget: { hot: 1, cold: 0 },
    spawn: { x: 0 },
    goals: [{ x: 20, r: 2 }],
  }
}

test('canPlaceAt：顶部禁带随世界高度比例收缩', () => {
  const normal = new LevelSimulation(levelFromJson(mk(40, 20, '8 - y')))
  expect(normal.canPlaceAt(0.5, 2.0)).toBe(false)
  expect(normal.canPlaceAt(0.5, 3.1)).toBe(true)

  const tiny = new LevelSimulation(levelFromJson(mk(40, 4, '3.5 - y')))
  expect(tiny.canPlaceAt(0.5, 0.6)).toBe(false)
  expect(tiny.canPlaceAt(0.5, 2.0)).toBe(true)
})

test('reject non-finite and off-world placements before projection, including URL restores', () => {
  const sim = new LevelSimulation(levelFromJson(mk(40, 20, '10')))
  for (const y of [NaN, Infinity, -Infinity, 21, 1e308]) {
    expect(sim.canPlaceAt(5, y)).toBe(false)
    expect(sim.placeSource(5, y, 'hot', true)).toBeNull()
  }
  expect(sim.placeSource(NaN, 10, 'hot')).toBeNull()
  expect(sim.hotLeft).toBe(1)
})

test('a snapped hillside placement stays bit-identical after sharing', () => {
  const sim = new LevelSimulation(levelFromJson(mk(76, 56, '44 - 0.47*x - y')))
  const first = sim.placeSource(6.69, 49, 'hot')!
  expect(first).not.toBeNull()
  sim.removeSource(first.id)
  sim.applySources([first])
  expect(sim.sources[0]).toMatchObject({ x: first.x, y: first.y })
})
