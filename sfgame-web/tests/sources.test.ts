import { expect, test } from 'vite-plus/test'
import { snapCoord, sourceItem } from '../app/game/state.ts'
import { surfaceY } from '../app/sim/terrain.ts'
import { DT, makeSim } from './fixture.ts'

test('预算与放置：扣减返还、最小间距、界外拒绝、入地吸附到净空', () => {
  const sim = makeSim()
  expect(sim.placeSource(16, 44, 'hot')).not.toBeNull()
  expect(sim.hotLeft).toBe(3)
  expect(sim.placeSource(17, 44, 'hot')).toBeNull()
  const buried = sim.placeSource(60, 55, 'hot')!
  expect(buried.y).toBe(snapCoord(surfaceY(sim.terrain, 60, 56) - 0.7))
  expect(sim.placeSource(0.4, 20, 'hot')).toBeNull()
  expect(sim.placeSource(75.8, 20, 'hot')).toBeNull()
  expect(sim.removeSource(buried.id)).toBe(true)
  expect(sim.hotLeft).toBe(3)
  sim.placeSource(30, 20, 'cold')
  sim.placeSource(40, 20, 'cold')
  expect(sim.placeSource(50, 20, 'cold')).toBeNull()
})

test('落点即记录值：编码往返位级相等，恢复不重建', () => {
  const sim = makeSim()
  const s = sim.placeSource(20.2731, 44.349, 'hot')!
  const back = sourceItem.decode(sourceItem.encode(s))!
  expect([back.x, back.y]).toEqual([s.x, s.y])
  sim.applySources([back])
  expect(sim.sources.map((q) => q.id)).toEqual([s.id])
})

test('applySources：撤销/替换/清空只动差异，存活源保留 id', () => {
  const sim = makeSim()
  const a = sim.placeSource(20, 44, 'hot')!
  sim.placeSource(36, 28, 'hot')
  sim.applySources([
    { x: 20, y: 44, kind: 'hot' },
    { x: 50, y: 16, kind: 'cold' },
  ])
  expect(sim.sources.map((s) => [s.x, s.kind])).toEqual([
    [20, 'hot'],
    [50, 'cold'],
  ])
  expect(sim.sources[0].id).toBe(a.id)
  sim.applySources([])
  expect([sim.sources.length, sim.hotLeft, sim.coldLeft]).toEqual([0, 4, 2])
})

test('restart：保留布源，流场清零，飞机与时钟复位', () => {
  const sim = makeSim({ spawn: { x: -5, y: 12, vx: 20 } })
  sim.placeSource(20, 44, 'hot')
  for (let i = 0; i < 60; i++) sim.step(DT)
  sim.restart()
  expect(sim.sources).toHaveLength(1)
  expect(sim.fluid.fieldViews().t.every((v) => v === 0)).toBe(true)
  expect([sim.plane.x, sim.plane.vx, sim.time]).toEqual([-5, 20, 0])
})

test('undoing removal restores heat injection order and keeps surviving IDs', () => {
  const sim = makeSim()
  const a = sim.placeSource(20, 30, 'hot')!
  const b = sim.placeSource(26, 30, 'cold')!
  sim.removeSource(a.id)
  sim.applySources([a, b])
  expect(sim.sources.map((s) => s.kind)).toEqual(['hot', 'cold'])
  expect(sim.sources[1].id).toBe(b.id)
})
