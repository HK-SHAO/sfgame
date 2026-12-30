// 近云随模拟漂移，远云只作布景。同一造型的实例化网格
import { InstancedMesh, Group, Object3D } from 'three'
import { ramp } from '../core/motion.ts'
import type { Terrain } from '../sim/terrain.ts'
import { geo, solid } from './kit.ts'
import type { Playback } from './playback.ts'

const FAR = 12
// 远云只在山峦层与层之间的空隙里飘
const FAR_BANDS = [
  [-27, -34],
  [-70, -80],
]

const mesh = (n: number) => {
  const m = new InstancedMesh(geo.cloud(), solid(), n)
  m.frustumCulled = false
  return m
}

export class CloudField {
  readonly group = new Group()
  private near: InstancedMesh | null = null
  private far: InstancedMesh | null = null
  private terrain: Terrain | null = null
  private world = { w: 0, h: 0 }
  private o = new Object3D()
  private at = new Float32Array(4)
  private clock = 0

  build(terrain: Terrain, world: { w: number; h: number }) {
    this.terrain = terrain
    this.world = world
    this.far ??= mesh(FAR)
    this.group.add(this.far)
  }

  update(dt: number, show: Playback, n: number) {
    this.clock += dt
    if (this.near?.count !== n) {
      if (this.near) {
        this.group.remove(this.near)
        this.near.dispose()
      }
      this.group.add((this.near = mesh(n)))
    }
    for (let i = 0; i < n; i++) {
      show.cloud(i, this.at)
      const [x, y, radius, alpha] = this.at
      // 靠近山体按净空收小，永不与坡地相交；整体退到装置与旗帜之后
      const room = this.terrain!.sample(x, y) - 2.4
      this.place(
        this.near!,
        i,
        x,
        -y,
        -9 - (i % 3) * 5,
        Math.min(radius * 0.62, Math.max(0, room * 0.8)) * ramp(alpha, 0, 0.7),
      )
    }
    const { w, h } = this.world
    for (let i = 0; i < FAR; i++) {
      const [z0, z1] = FAR_BANDS[i % 2]
      const a = (i * 0.618) % 1
      const z = z0 + (z1 - z0) * a
      const span = w + 90 - z * 1.1
      const u = (((i * 0.381966) % 1) + (this.clock * (0.5 + a * 0.5)) / span) % 1
      // 两端渐隐渐显，绕回时看不出瞬移
      const edge = ramp(u, 0, 0.06) * (1 - ramp(u, 0.94, 1))
      const y = -h * (0.04 + 0.34 * ((i * 0.7548) % 1)) - z * 0.12
      this.place(this.far!, i, (u - 0.5) * span + w / 2, y, z, (3.6 + ((i * 0.27) % 1) * 4.2) * edge)
    }
    this.near!.instanceMatrix.needsUpdate = this.far!.instanceMatrix.needsUpdate = true
  }

  private place(m: InstancedMesh, i: number, x: number, y: number, z: number, size: number) {
    this.o.position.set(x, y, z)
    this.o.scale.setScalar(Math.max(1e-3, size))
    this.o.updateMatrix()
    m.setMatrixAt(i, this.o.matrix)
  }
}
