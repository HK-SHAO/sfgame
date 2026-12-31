// 流式播放，整曲不解码进内存；起停与变速一律渐变
import { locale } from './locale.ts'
import { Glide } from './motion.ts'

const bgmUrl = import.meta.glob<string>('../../assets/bgm-main.ogg', {
  eager: true,
  query: '?url',
  import: 'default',
})['../../assets/bgm-main.ogg']

const iosUrl = import.meta.glob<string>('../../.cache/bgm-ios.m4a', {
  eager: true,
  query: '?url',
  import: 'default',
})['../../.cache/bgm-ios.m4a']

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
  private gain: GainNode | null = null
  private paused = false
  private hostPlaying = false
  private level = new Glide()
  private pace = new Glide(1)
  private rate = 1
  private timer = 0
  muted = false

  // 幂等：在用户手势里反复调用，直到浏览器放行
  start(ctx: AudioContext | null) {
    if (!bgmUrl) return
    if (!this.el && !this.failed) {
      try {
        const audio = new Audio()
        audio.preload = 'none'
        const useAac =
          iosUrl && !audio.canPlayType('audio/ogg; codecs="opus"') && audio.canPlayType('audio/mp4; codecs="mp4a.40.2"')
        audio.src = useAac ? iosUrl : bgmUrl
        this.el = audio
      } catch {
        this.failed = true
        return
      }
      describe()
      const el = this.el
      el.loop = true
      el.preload = 'none'
      try {
        el.volume = 0
      } catch {}
      // iOS 可能忽略媒体元素音量，用已解锁的音频上下文控制同一条音轨。
      if (el.volume !== 0 && ctx) {
        try {
          const gain = ctx.createGain()
          gain.gain.setValueAtTime(0, ctx.currentTime)
          gain.connect(ctx.destination)
          ctx.createMediaElementSource(el).connect(gain)
          this.gain = gain
        } catch {}
      }
      el.addEventListener('error', () => {
        if (iosUrl && !el.src.endsWith('.m4a') && el.error?.code === 4) {
          el.src = iosUrl
          this.drive()
          return
        }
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

  setHostPlaying(playing: boolean) {
    if (this.hostPlaying === playing) return
    this.hostPlaying = playing
    this.drive()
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
    return !this.muted && !this.hostPlaying && !this.paused && !document.hidden
  }

  private drive() {
    if (!this.el) return
    // 被拒（尚无手势）时静默，下次手势会重试
    if (this.audible && this.el.paused) void this.el.play().catch(() => {})
    if (this.timer === 0) this.timer = window.setInterval(this.tick, TICK_MS)
  }

  private tick = () => {
    const el = this.el
    const to = this.audible ? 1 : 0
    const v = this.level.step(to, TICK_MS / 1000, FADE)
    const r = this.pace.step(this.rate, TICK_MS / 1000, FADE)
    if (el) {
      const volume = Math.min(1, Math.max(0, v)) * BGM_VOLUME
      if (this.gain) this.gain.gain.setTargetAtTime(volume, this.gain.context.currentTime, 0.02)
      else
        try {
          el.volume = volume
        } catch {}
      try {
        el.playbackRate = Math.min(RATE_MAX, Math.max(RATE_MIN, r))
      } catch {}
      if (to === 0 && v < 0.01) el.pause()
    }
    if (el && !(this.level.settled(to) && this.pace.settled(this.rate))) return
    clearInterval(this.timer)
    this.timer = 0
  }
}

export const bgm = new Bgm()
