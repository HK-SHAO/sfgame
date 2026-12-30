// 以帧间隔为口径：GPU 超载时主线程耗时看不出来。只降不升，来回切档比稳定的低一档更难看。
// 例外：连降两档仍无改善，说明帧率被系统锁住（iOS 省电模式），退回起点并停止治理；
// 只降一档不足为凭，垂直同步会把小幅改善抹平
export interface Quality {
  dpr: number
  samples: number
  // 阴影贴图边长，0 = 关闭
  shadow: number
  bloom: boolean
  grass: number
}

export const TIERS: readonly Quality[] = [
  { dpr: 2, samples: 4, shadow: 2048, bloom: true, grass: 9000 },
  { dpr: 1.5, samples: 4, shadow: 2048, bloom: true, grass: 9000 },
  { dpr: 1.25, samples: 2, shadow: 1024, bloom: true, grass: 6000 },
  { dpr: 1, samples: 0, shadow: 1024, bloom: false, grass: 3500 },
  { dpr: 0.75, samples: 0, shadow: 0, bloom: false, grass: 2000 },
]

const SLOW_MS = 1000 / 45
// 单帧超过此值视为切后台/加载卡顿，不计入
const STALL_MS = 250
const WINDOW = 90
const SLOW_SHARE = 0.6
const FUTILE_RATIO = 0.95
// 换关/降档后的着色器编译与纹理上传窗口
const SETTLE_FRAMES = 45

export class Governor {
  private tier: number
  private frames = 0
  private slow = 0
  private total = 0
  private origin: { tier: number; mean: number } | null = null
  private locked = false
  private settle = SETTLE_FRAMES
  private readonly tiers: readonly Quality[]

  constructor(tiers: readonly Quality[] = TIERS, start = 0) {
    this.tiers = tiers
    this.tier = Math.min(start, tiers.length - 1)
  }

  get level(): number {
    return this.tier
  }

  get quality(): Quality {
    return this.tiers[this.tier]
  }

  ease() {
    this.settle = SETTLE_FRAMES
    this.frames = this.slow = this.total = 0
  }

  record(intervalMs: number): boolean {
    if (this.locked) return false
    if (this.settle > 0) {
      this.settle--
      return false
    }
    if (intervalMs > STALL_MS) return false
    this.frames++
    this.total += intervalMs
    if (intervalMs > SLOW_MS) this.slow++
    if (this.frames < WINDOW) return false
    const mean = this.total / this.frames
    const slow = this.slow / this.frames > SLOW_SHARE
    this.frames = this.slow = this.total = 0
    if (!slow) return false
    if (!this.origin || mean < this.origin.mean * FUTILE_RATIO) this.origin = { tier: this.tier, mean }
    else if (this.tier - this.origin.tier >= 2) {
      this.tier = this.origin.tier
      this.locked = true
      return true
    }
    if (this.tier >= this.tiers.length - 1) return false
    this.tier++
    this.ease()
    return true
  }
}
