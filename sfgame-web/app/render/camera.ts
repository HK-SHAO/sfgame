// 运镜：目标可以突变，机位、朝向与视窗平移始终 C² 连续
import { PerspectiveCamera, Vector3 } from 'three'
import { NO_INSETS } from '../core/viewport.ts'
import { Glide } from '../core/motion.ts'
import { FOV, frameWorld, PITCH, placeCamera, type Framing } from './rig.ts'

export interface Shot {
  // 主页实景：缓慢巡游；正式游玩时机位近乎静止
  home: boolean
  // 过关后推近飞机
  close: boolean
  subject: Vector3
}

export class Camera {
  readonly cam = new PerspectiveCamera(FOV, 1, 8, 760)
  readonly look = { x: new Glide(), y: new Glide() }
  private calm: boolean
  private safe = NO_INSETS
  private w = 1
  private h = 1
  private framing: Framing = { target: new Vector3(38, -28, 0), distance: 150 }
  // 运镜只保存相对取景框的偏移和倍率，转屏后首帧即按新画幅投影，避免落点继续漂移。
  private at = { x: new Glide(), y: new Glide(), scale: new Glide(1), pitch: new Glide(PITCH), yaw: new Glide() }
  private lookTo = { x: 0, y: 0 }
  private inset = new Glide()
  private insetTo = 0
  private sway = new Glide(1)
  private clock = 0
  private arriving = true
  private target = new Vector3()

  constructor(calm: boolean) {
    this.calm = calm
  }

  resize(w: number, h: number, world: { w: number; h: number }, safe = NO_INSETS) {
    this.safe = safe
    this.w = w
    this.h = h
    this.cam.aspect = w / h
    this.frame(world)
  }

  // 下缘被面板占去的比例 0..1：平移视窗使玩法区落在剩余空间中央
  setInset(bottom: number) {
    this.insetTo = bottom
  }

  setLook(x: number, y: number) {
    this.lookTo.x = x
    this.lookTo.y = y
  }

  // 新场景自溶解中登场，机位可以直接落位；游玩时从稍远处飞入
  arrive(world: { w: number; h: number }, home: boolean) {
    this.arriving = true
    this.frame(world)
    const back = home || this.calm ? 0 : 1
    this.inset.jump(this.insetTo)
    this.at.x.jump(0)
    this.at.y.jump(0)
    this.at.scale.jump(1 + 0.16 * back)
    this.at.pitch.jump(PITCH + 0.07 * back)
    this.at.yaw.jump(-0.16 * back)
  }

  private frame(world: { w: number; h: number }) {
    // 取景按无偏移投影求解，否则偏移会被求解器抵消
    const width = Math.max(1, this.w - this.safe.left - this.safe.right)
    const height = Math.max(1, this.h - this.safe.top - this.safe.bottom)
    this.cam.aspect = width / height
    this.cam.clearViewOffset()
    this.framing = frameWorld(this.cam, world)
    this.framing.distance *= this.h / height
    this.cam.aspect = this.w / this.h
    this.cam.updateProjectionMatrix()
  }

  step(dt: number, shot: Shot) {
    this.clock += dt
    const t = this.clock
    const { target, distance } = this.framing
    const live = this.calm ? 0 : 1
    const close = shot.close && !shot.home ? live : 0
    const omega = this.arriving || shot.home ? 3.4 : 4.6
    if (this.arriving && this.at.yaw.settled(0, 1e-3)) this.arriving = false
    const lx = this.look.x.step(this.lookTo.x, dt, 6)
    const ly = this.look.y.step(this.lookTo.y, dt, 6)
    const x = target.x + this.at.x.step((shot.subject.x - target.x) * 0.42 * close, dt, omega)
    const y = target.y + this.at.y.step((shot.subject.y - target.y) * 0.42 * close, dt, omega)
    const far = distance * this.at.scale.step(shot.home ? 0.9 : 1 - 0.22 * close, dt, omega)
    const sway = this.sway.step(live * (shot.home ? 1 : 0.05 + 0.3 * close), dt, 2.4)
    const pitch = this.at.pitch.step(PITCH + (shot.home ? 0.02 : 0), dt, omega)
    const yaw = this.at.yaw.step(0, dt, omega)
    const { left, right, top, bottom } = this.safe
    const covered = Math.max(bottom, this.h * this.inset.step(this.insetTo, dt, 4.6))
    this.cam.setViewOffset(this.w, this.h, (right - left) / 2, (covered - top) / 2, this.w, this.h)
    placeCamera(
      this.cam,
      this.target.set(x, y, 0),
      far,
      pitch + Math.sin(t * 0.083) * 0.03 * sway - live * ly * 0.014,
      yaw + Math.sin(t * 0.13) * 0.13 * sway + live * lx * 0.022,
    )
  }
}
