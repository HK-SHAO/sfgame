import { levelFromJson } from '../app/game/level-format.ts'
import { LevelSimulation } from '../app/game/simulation.ts'
import type { LevelJson } from '../app/game/types.ts'

export const DT = 1 / 60

export const FLAT: LevelJson = {
  id: 'test',
  name: 't',
  tagline: 't',
  win: { title: 't', text: 't' },
  world: { w: 76, h: 56, cell: 0.75 },
  terrain: { sdf: '50 - y' },
  budget: { hot: 4, cold: 2 },
  spawn: { x: 10, y: 10 },
  goals: [{ x: 60, r: 6 }],
}

export const makeLevel = (over: Partial<LevelJson> = {}) => levelFromJson({ ...FLAT, ...over })
export const makeSim = (over: Partial<LevelJson> = {}) => new LevelSimulation(makeLevel(over))

export function teleport(sim: LevelSimulation, x: number, y: number) {
  sim.plane.x = x
  sim.plane.y = y
  sim.plane.vx = 0
  sim.plane.vy = 0
  sim.step(DT)
}
