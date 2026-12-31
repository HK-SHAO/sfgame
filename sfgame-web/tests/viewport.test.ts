import { expect, test } from 'vite-plus/test'
import { Vector3 } from 'three'
import { hostInsets, mergeInsets, NO_INSETS } from '../app/core/viewport.ts'
import { Camera } from '../app/render/camera.ts'

test('system and host overlap once and malformed edges do not suppress valid edges', () => {
  const view = { width: 390, height: 844 }
  const system = { ...NO_INSETS, top: 47, bottom: 34 }
  const host = hostInsets(view, { top: 174, left: -2, bottom: 24, right: NaN }, { width: 1170, height: 2532 })
  expect(mergeInsets(system, host)).toEqual({ ...NO_INSETS, top: 58, bottom: 34 })
  expect(hostInsets(view, { left: 250, right: 19, top: Infinity })).toEqual({ ...NO_INSETS, right: 19 })
  expect(hostInsets(view, { top: 70 }, { width: 844, height: 390 })).toEqual(NO_INSETS)
})

test('camera keeps the flight plane within asymmetric insets after rotating', () => {
  const camera = new Camera(true)
  const world = { w: 76, h: 56 }
  for (const [width, height, top, right, bottom, left] of [
    [390, 844, 68, 0, 34, 0],
    [844, 390, 24, 12, 21, 59],
    [740, 360, 42, 52, 24, 15],
  ]) {
    camera.resize(width, height, world, { top, right, bottom, left })
    camera.arrive(world, false)
    camera.step(1 / 60, { home: false, close: false, subject: new Vector3() })
    for (const x of [0, world.w])
      for (const y of [0, -world.h]) {
        const p = new Vector3(x, y, 0).project(camera.cam)
        const u = (width * (1 + p.x)) / 2
        const v = (height * (1 - p.y)) / 2
        expect(u).toBeGreaterThanOrEqual(left)
        expect(u).toBeLessThanOrEqual(width - right)
        expect(v).toBeGreaterThanOrEqual(top)
        expect(v).toBeLessThanOrEqual(height - bottom)
      }
  }
})
