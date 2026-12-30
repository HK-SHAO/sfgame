import { expect, test } from 'vite-plus/test'
import { LevelSimulation } from '../app/game/simulation.ts'
import { createEngine } from '../app/wasm/engine.ts'
import { DT, makeLevel } from './fixture.ts'

// 引擎跨关复用：init 若漏复位任何内核缓冲，旧关残留会在新关首帧即分叉
test('同一引擎换关后与全新引擎逐位同结果', () => {
  const hill = makeLevel({ id: 'hill', terrain: { sdf: '48 - 20*ss((x-30)/8) - y' }, ambient: { x: 2, y: 0 } })
  const pit = makeLevel({
    id: 'pit',
    terrain: { sdf: 'min(flat(50), circle(40,30,8))' },
    spawn: { x: 5, y: 20, vx: 14 },
  })
  const run = (level: typeof hill, engine: ReturnType<typeof createEngine>) => {
    const sim = new LevelSimulation(level, engine)
    sim.placeSource(20, 30, 'hot')
    sim.placeSource(55, 20, 'cold')
    for (let i = 0; i < 200; i++) sim.step(DT)
    return { ...sim.plane }
  }
  const engine = createEngine()
  run(hill, engine)
  expect(run(pit, engine)).toEqual(run(pit, createEngine()))
}, 30000)
