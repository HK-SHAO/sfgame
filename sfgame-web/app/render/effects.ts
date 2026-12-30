// 一次性反馈：每种事件对应一束粒子与一圈冲击环。只在事发处动，不晃镜头
import { Color } from 'three'
import type { Bursts, Spray } from './bursts.ts'
import { SHAPE } from './bursts.ts'
import { BALLOON_COLORS } from './kit.ts'

type Rgb = [number, number, number]
const rgb = (hex: number): Rgb => {
  const c = new Color(hex)
  return [c.r, c.g, c.b]
}
const WHITE: Rgb = [1, 1, 1]
const GOLD = [rgb(0xffd257), rgb(0xfff2c0), rgb(0xffa93a)]
const CYAN = [rgb(0x6ff5ff), WHITE]
const PARTY = BALLOON_COLORS.map(rgb)
const FIRE = [rgb(0xff6a2e), rgb(0xffc04d)]
const ICE = [rgb(0x5fb4ff), rgb(0xe2f5ff)]

// 坐标一律为世界系（y 向下）
export class Effects {
  private bursts: Bursts
  private thin: number

  constructor(bursts: Bursts, calm: boolean) {
    this.bursts = bursts
    this.thin = calm ? 1 / 3 : 1
  }

  placed(x: number, y: number, hot: boolean) {
    const colors = hot ? FIRE : ICE
    this.dots(x, y, 18, colors, [5, 13], [0.4, 0.9], [0.3, 0.6], 4)
    this.shock(x, y, colors[0], 7)
  }

  removed(x: number, y: number) {
    this.dots(x, y, 12, [WHITE], [2, 7], [0.5, 1.1], [0.25, 0.5], 5)
  }

  vanished(x: number, y: number) {
    this.dots(x, y, 14, [WHITE], [2, 8], [0.5, 1.2], [0.3, 0.7], 4)
  }

  popped(x: number, y: number, r: number, i: number) {
    const color = PARTY[i % PARTY.length]
    this.spray({
      x,
      y,
      n: 26,
      shape: SHAPE.chip,
      colors: [color, WHITE],
      speed: [6, 17],
      size: [0.5, 1],
      life: [0.7, 1.5],
      gravity: 9,
      drag: 1.6,
    })
    this.shock(x, y, color, r * 5)
  }

  feather(x: number, y: number) {
    this.dots(x, y, 22, GOLD, [3, 12], [0.35, 0.85], [0.4, 1], 3, -2)
    this.shock(x, y, GOLD[0], 8)
  }

  ring(x: number, y: number, dir: number) {
    this.spray({
      x,
      y,
      n: 26,
      shape: SHAPE.dot,
      colors: CYAN,
      dir: -dir,
      cone: 0.35,
      speed: [10, 30],
      size: [0.3, 0.8],
      life: [0.25, 0.7],
      drag: 2,
    })
    this.shock(x, y, CYAN[0], 12)
  }

  landed(x: number, y: number, speed: number, dust: number) {
    this.spray({
      x,
      y: y + 0.4,
      n: Math.min(14, 4 + Math.round(speed * 3)),
      shape: SHAPE.dot,
      colors: [rgb(dust)],
      speed: [1, 4],
      size: [0.6, 1.4],
      life: [0.3, 0.7],
      drag: 3,
      dir: Math.PI / 2,
      cone: 1.4,
    })
  }

  goal(x: number, y: number, won: boolean, color: number) {
    for (const side of won ? [-1, 0, 1] : [0]) {
      this.spray({
        x: x + side * 3,
        y,
        n: won ? 60 : 34,
        shape: SHAPE.chip,
        colors: PARTY,
        speed: [10, won ? 30 : 20],
        size: [0.5, 1.1],
        life: [1.2, 2.6],
        gravity: 11,
        drag: 1.3,
        dir: Math.PI / 2 - side * 0.35,
        cone: 0.75,
      })
    }
    this.shock(x, y, rgb(color), won ? 26 : 16)
  }

  private dots(
    x: number,
    y: number,
    n: number,
    colors: Rgb[],
    speed: [number, number],
    size: [number, number],
    life: [number, number],
    drag: number,
    gravity = 0,
  ) {
    this.spray({ x, y, n, shape: SHAPE.dot, colors, speed, size, life, drag, gravity })
  }

  private shock(x: number, y: number, color: Rgb, size: number) {
    this.spray({
      x,
      y,
      z: 0.6,
      n: 1,
      shape: SHAPE.ring,
      colors: [color],
      speed: [0, 0],
      size: [size, size],
      life: [0.55, 0.55],
    })
  }

  private spray(s: Spray) {
    this.bursts.spawn({ ...s, y: -s.y, n: Math.ceil(s.n * this.thin) })
  }
}
