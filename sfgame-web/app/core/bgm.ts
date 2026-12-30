// 流式播放，整曲不解码进内存；起停与变速一律渐变
import { locale } from './locale.ts'
import { Glide } from './motion.ts'

const bgmUrl = import.meta.glob<string>('../../assets/bgm-main.ogg', {
  eager: true,
  query: '?url',
  import: 'default',
})['../../assets/bgm-main.ogg']

const BGM_VOLUME = 0.05
// HTMLMediaElement.playbackRate 的支持范围
const RATE_MIN = 0.0625
const RATE_MAX = 16
const TICK_MS = 30
const FADE = 9

function describe() {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return
  try {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: locale === 'en' ? 'Shaofeng · Shape the wind' : '烧风 · 用温度创造风',
      artist: 'Shaofeng',
      artwork: [{ src: './icon.png', sizes: '512x512', type: 'image/png' }],
    })
  } catch {}
}

class Bgm {
  private el: HTMLAudioElement | null = null
  private failed = false
  private paused = false
  private level = new Glide()
  private pace = new Glide(1)
  private rate = 1
  private timer = 0
  muted = false

  // 幂等：在用户手势里反复调用，直到浏览器放行
  start() {
    if (!bgmUrl) return
    if (!this.el && !this.failed) {
      try {
        this.el = new Audio(bgmUrl)
      } catch {
        this.failed = true
        return
      }
      describe()
      const el = this.el
      el.loop = true
      el.preload = 'none'
      el.volume = 0
      el.addEventListener('error', () => {
        this.failed = true
        this.el = null
      })
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) this.el?.pause()
        this.drive()
      })
    }
    this.drive()
  }

  updateMetadata() {
    if (this.el && bgmUrl) describe()
  }

  setPaused(p: boolean) {
    this.paused = p
    this.drive()
  }

  setMuted(m: boolean) {
    this.muted = m
    this.drive()
  }

  setRate(rate: number) {
    this.rate = Math.min(RATE_MAX, Math.max(RATE_MIN, rate))
    this.drive()
  }

  private get audible() {
    return !this.muted && !this.paused && !document.hidden
  }

  private drive() {
    if (!this.el) return
    // 被拒（尚无手势）时静默，下次手势会重试
    if (this.audible) void this.el.play().catch(() => {})
    if (this.timer === 0) this.timer = window.setInterval(this.tick, TICK_MS)
  }

  private tick = () => {
    const el = this.el
    const to = this.audible ? 1 : 0
    const v = this.level.step(to, TICK_MS / 1000, FADE)
    const r = this.pace.step(this.rate, TICK_MS / 1000, FADE)
    if (el) {
      // iOS 的 volume 只读：赋值无效但不报错，此时退化为直接起停
      el.volume = Math.min(1, Math.max(0, v)) * BGM_VOLUME
      el.playbackRate = Math.min(RATE_MAX, Math.max(RATE_MIN, r))
      if (to === 0 && v < 0.01) el.pause()
    }
    if (el && !(this.level.settled(to) && this.pace.settled(this.rate))) return
    clearInterval(this.timer)
    this.timer = 0
  }
}

export const bgm = new Bgm()
