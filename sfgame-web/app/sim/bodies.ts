import type { FluidLike } from './fluid.ts'
import type { TerrainLike } from './terrain.ts'

// 质点模型：速度向当地风指数收敛，外加重力；地形是 SDF 边界。没有墙，也没有升力与力矩，
// angle 只是表现
export interface Body {
  x: number
  y: number
  vx: number
  vy: number
  angle: number
}

// 上升风超过它则抬升，不足则下落；也是终端坠落速度
const HOVER_WIND = 1.0
// 1/s，取自真实纸飞机：滑翔约 5 m/s、升阻比约 5，惯性段 τ ≈ 1 s
const DRAG_K = 1.0
const GRAVITY = DRAG_K * HOVER_WIND
// 摩擦角 arctan 0.3 ≈ 16.7°，更陡的坡停不住
const GROUND_FRICTION_MU = 0.3
const ATT_RATE = 10

export function createBody(x: number, y: number): Body {
  return { x, y, vx: 0, vy: 0, angle: 0 }
}

const tmpAir = { x: 0, y: 0 }
const tmpN = { x: 0, y: 0 }

function wrapAngle(a: number): number {
  return a - Math.PI * 2 * Math.round(a / (Math.PI * 2))
}

export function stepBody(body: Body, fluid: FluidLike, dt: number, terrain: TerrainLike) {
  fluid.sampleVelocity(body.x, body.y, tmpAir)
  const k = Math.min(1, DRAG_K * dt)
  body.vx += (tmpAir.x - body.vx) * k
  body.vy += GRAVITY * dt + (tmpAir.y - body.vy) * k
  body.x += body.vx * dt
  body.y += body.vy * dt

  const d = terrain.sample(body.x, body.y)
  if (d < 0) {
    terrain.normal(body.x, body.y, tmpN)
    body.x -= tmpN.x * d
    body.y -= tmpN.y * d
    const vn = body.vx * tmpN.x + body.vy * tmpN.y
    if (vn < 0) {
      body.vx -= vn * tmpN.x
      body.vy -= vn * tmpN.y
    }
    // 不用 Math.hypot：V8 与 JSC 末位不同，长时程会放大
    const sp = Math.sqrt(body.vx * body.vx + body.vy * body.vy)
    if (sp > 0) {
      const fric = GROUND_FRICTION_MU * GRAVITY * dt
      const s = sp > fric ? (sp - fric) / sp : 0
      body.vx *= s
      body.vy *= s
    }
  }

  const speed = Math.sqrt(body.vx * body.vx + body.vy * body.vy)
  if (speed > 0.01) {
    body.angle += wrapAngle(Math.atan2(body.vy, body.vx) - body.angle) * Math.min(1, ATT_RATE * dt)
  }
}
