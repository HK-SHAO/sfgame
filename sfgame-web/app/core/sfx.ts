import { name } from '../../package.json'

// 音频是锦上添花：任何异常都静默，绝不打断游戏
const STORAGE_KEY = `${name}.muted`
const MASTER_GAIN = 0.5

// Paul Kellet 粉红噪声：1/f 谱接近自然风的湍流能量分布
function makePinkNoiseBuffer(ctx: AudioContext): AudioBuffer {
  const len = ctx.sampleRate * 2
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate)
  const data = buffer.getChannelData(0)
  let b0 = 0
  let b1 = 0
  let b2 = 0
  let b3 = 0
  let b4 = 0
  let b5 = 0
  let b6 = 0
  for (let i = 0; i < len; i++) {
    const white = Math.random() * 2 - 1
    b0 = 0.99886 * b0 + white * 0.0555179
    b1 = 0.99332 * b1 + white * 0.0750759
    b2 = 0.969 * b2 + white * 0.153852
    b3 = 0.8665 * b3 + white * 0.3104856
    b4 = 0.55 * b4 + white * 0.5329522
    b5 = -0.7616 * b5 - white * 0.016898
    data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11
    b6 = white * 0.115926
  }
  return buffer
}

interface WindVoiceOptions {
  baseFreq: number
  freqSpan: number
  vFull: number
  maxGain: number
  tau: number
}

// 响度 ∝ (v/vFull)²，近似气动噪声
class WindVoice {
  private opts: WindVoiceOptions
  private gainNode: GainNode
  private filter: BiquadFilterNode
  private panner: StereoPannerNode | null = null
  private level = 0
  private freq = 0

  constructor(ctx: AudioContext, dest: AudioNode, noise: AudioBuffer, opts: WindVoiceOptions, stereo = false) {
    this.opts = opts
    const src = ctx.createBufferSource()
    src.buffer = noise
    src.loop = true
    this.filter = ctx.createBiquadFilter()
    this.filter.type = 'bandpass'
    this.filter.frequency.value = opts.baseFreq
    this.freq = opts.baseFreq
    this.filter.Q.value = 0.85
    this.gainNode = ctx.createGain()
    this.gainNode.gain.value = 0
    src.connect(this.filter)
    this.filter.connect(this.gainNode)
    if (stereo) {
      this.panner = ctx.createStereoPanner()
      this.gainNode.connect(this.panner)
      this.panner.connect(dest)
    } else {
      this.gainNode.connect(dest)
    }
    src.start()
  }

  setPan(value: number) {
    this.panner?.pan.setTargetAtTime(value, this.panner.context.currentTime, 0.05)
  }

  update(speed: number, dt: number) {
    const t = Math.min(1, Math.max(0, speed) / this.opts.vFull)
    const target = t * t * this.opts.maxGain
    const k = 1 - Math.exp(-dt / this.opts.tau)
    this.level += (target - this.level) * k
    const now = this.gainNode.context.currentTime
    this.gainNode.gain.setTargetAtTime(this.level, now, 0.03)
    this.freq += (this.opts.baseFreq + this.opts.freqSpan * t - this.freq) * k
    this.filter.frequency.setTargetAtTime(this.freq, now, 0.03)
  }

  silence() {
    this.level = 0
    this.gainNode.gain.setTargetAtTime(0, this.gainNode.context.currentTime, 0.25)
  }
}

class Sfx {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private noiseBuf: AudioBuffer | null = null
  private bed: WindVoice | null = null
  private planeWind: WindVoice | null = null
  muted = false

  constructor() {
    try {
      this.muted = localStorage.getItem(STORAGE_KEY) === '1'
    } catch {}
  }

  unlock() {
    if (!this.ctx) {
      const Ctor =
        window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!Ctor) return
      try {
        this.ctx = new Ctor()
        this.master = this.ctx.createGain()
        this.master.gain.value = this.muted ? 0 : MASTER_GAIN
        this.master.connect(this.ctx.destination)
        this.noiseBuf = makePinkNoiseBuffer(this.ctx)
        this.bed = new WindVoice(this.ctx, this.master, this.noiseBuf, {
          baseFreq: 180,
          freqSpan: 420,
          vFull: 9,
          maxGain: 0.16,
          tau: 0.6,
        })
        this.planeWind = new WindVoice(
          this.ctx,
          this.master,
          this.noiseBuf,
          {
            baseFreq: 420,
            freqSpan: 900,
            vFull: 8,
            maxGain: 0.3,
            tau: 0.18,
          },
          true,
        )
        document.addEventListener('visibilitychange', () => {
          if (!this.ctx) return
          if (document.hidden) void this.ctx.suspend()
          // iOS 被打断后停在 'interrupted' 且不会自行恢复
          else if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => {})
        })
      } catch {
        this.ctx = null
        this.master = null
        return
      }
    }
    if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => {})
  }

  // planeRel 是相对空气的速度：随风飘安静，切开空气才呼啸
  updateWind(fieldWind: number, planeRel: number, dt: number) {
    if (!this.ctx || !this.bed || !this.planeWind) return
    this.bed.update(fieldWind, dt)
    this.planeWind.update(planeRel, dt)
  }

  fadeOutWind() {
    this.bed?.silence()
    this.planeWind?.silence()
  }

  setPlanePan(x: number, worldW: number) {
    this.planeWind?.setPan(Math.max(-1, Math.min(1, (x / worldW) * 2 - 1)))
  }

  land(impact: number) {
    if (this.muted || !this.ctx || !this.master || !this.noiseBuf) return
    try {
      const t0 = this.ctx.currentTime
      const src = this.ctx.createBufferSource()
      src.buffer = this.noiseBuf
      src.playbackRate.value = 0.7 + Math.random() * 0.4
      const lp = this.ctx.createBiquadFilter()
      lp.type = 'lowpass'
      lp.frequency.value = 260 + 320 * Math.min(1, impact / 6)
      const g = this.ctx.createGain()
      const peak = Math.min(0.5, 0.06 + impact * 0.045)
      g.gain.setValueAtTime(0.0001, t0)
      g.gain.exponentialRampToValueAtTime(peak, t0 + 0.005)
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.17)
      src.connect(lp)
      lp.connect(g)
      g.connect(this.master)
      src.start(t0, Math.random() * 1.4, 0.22)
      this.releaseWhenDone(src, [src, lp, g])
    } catch {}
  }

  toggleMuted(): boolean {
    this.muted = !this.muted
    try {
      localStorage.setItem(STORAGE_KEY, this.muted ? '1' : '0')
    } catch {}
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : MASTER_GAIN, this.ctx.currentTime, 0.12)
    }
    return this.muted
  }

  private releaseWhenDone(src: AudioScheduledSourceNode, nodes: Array<AudioNode | AudioScheduledSourceNode>) {
    const cleanup = () => {
      for (const n of nodes) {
        try {
          n.disconnect()
        } catch {}
      }
    }
    try {
      src.addEventListener('ended', cleanup, { once: true })
    } catch {
      window.setTimeout(cleanup, 2000)
    }
  }

  private fmTone(f: number, dur: number, peak: number, ratio: number, index: number, delay = 0) {
    if (this.muted || !this.ctx || !this.master) return
    try {
      const t0 = this.ctx.currentTime + delay
      const car = this.ctx.createOscillator()
      car.type = 'sine'
      car.frequency.value = f
      const mod = this.ctx.createOscillator()
      mod.type = 'sine'
      mod.frequency.value = f * ratio
      const mg = this.ctx.createGain()
      mg.gain.setValueAtTime(f * index, t0)
      mg.gain.exponentialRampToValueAtTime(Math.max(1, f * 0.05), t0 + dur * 0.7)
      mod.connect(mg)
      mg.connect(car.frequency)
      const g = this.ctx.createGain()
      g.gain.setValueAtTime(0.0001, t0)
      g.gain.exponentialRampToValueAtTime(peak, t0 + 0.012)
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
      car.connect(g)
      g.connect(this.master)
      car.start(t0)
      mod.start(t0)
      car.stop(t0 + dur + 0.05)
      mod.stop(t0 + dur + 0.05)
      this.releaseWhenDone(car, [car, mod, mg, g])
    } catch {}
  }

  private noiseBurst(cutoff: number, dur: number, peak: number, delay = 0) {
    if (this.muted || !this.ctx || !this.master || !this.noiseBuf) return
    try {
      const t0 = this.ctx.currentTime + delay
      const src = this.ctx.createBufferSource()
      src.buffer = this.noiseBuf
      src.playbackRate.value = 0.9 + Math.random() * 0.2
      const lp = this.ctx.createBiquadFilter()
      lp.type = 'lowpass'
      lp.frequency.value = cutoff
      const g = this.ctx.createGain()
      g.gain.setValueAtTime(0.0001, t0)
      g.gain.exponentialRampToValueAtTime(peak, t0 + 0.005)
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
      src.connect(lp)
      lp.connect(g)
      g.connect(this.master)
      src.start(t0, Math.random() * 1.4, dur + 0.05)
      this.releaseWhenDone(src, [src, lp, g])
    } catch {}
  }

  private tone(f0: number, f1: number, dur: number, type: OscillatorType, peak: number, delay = 0) {
    if (this.muted || !this.ctx || !this.master) return
    try {
      const t0 = this.ctx.currentTime + delay
      const osc = this.ctx.createOscillator()
      const gain = this.ctx.createGain()
      osc.type = type
      osc.frequency.setValueAtTime(Math.max(1, f0), t0)
      osc.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t0 + dur)
      gain.gain.setValueAtTime(0.0001, t0)
      gain.gain.exponentialRampToValueAtTime(peak, t0 + 0.012)
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
      osc.connect(gain)
      gain.connect(this.master)
      osc.start(t0)
      osc.stop(t0 + dur + 0.05)
      this.releaseWhenDone(osc, [osc, gain])
    } catch {}
  }

  grab() {
    this.tone(880, 660, 0.045, 'sine', 0.1)
  }

  pause(paused: boolean) {
    if (paused) this.tone(392, 294, 0.08, 'sine', 0.2)
    else this.tone(294, 392, 0.08, 'sine', 0.2)
  }

  placeHot() {
    const f = 620 * (0.95 + Math.random() * 0.1)
    this.tone(f, f * 0.52, 0.14, 'sine', 0.4)
    this.noiseBurst(520, 0.1, 0.15)
  }

  placeCold() {
    this.fmTone(1567.98, 0.24, 0.28, 3.07, 3.5)
    this.fmTone(2349.32, 0.18, 0.13, 3.07, 3, 0.05)
  }

  remove() {
    this.tone(260, 180, 0.07, 'triangle', 0.3)
  }

  balloonPop() {
    const f = 620 * (0.9 + Math.random() * 0.3)
    this.noiseBurst(2600, 0.06, 0.3)
    this.tone(f, f * 1.9, 0.05, 'triangle', 0.14)
  }

  // 光羽：五声音阶逐枚上行，连收成旋律
  feather(n: number) {
    const f = 659.25 * [1, 1.125, 1.25, 1.5, 1.6875, 2, 2.25, 2.5][Math.min(7, Math.max(0, n - 1))]
    this.fmTone(f, 0.42, 0.24, 3, 1.8)
    this.fmTone(f * 2, 0.6, 0.09, 2, 1.2, 0.06)
  }

  ring() {
    this.tone(240, 980, 0.26, 'sine', 0.24)
    this.tone(480, 1480, 0.2, 'triangle', 0.08, 0.03)
    this.noiseBurst(1500, 0.32, 0.26)
  }

  star(i: number) {
    this.fmTone([783.99, 987.77, 1318.51][i] ?? 1318.51, 0.5, 0.26, 2.99, 2.4)
    this.noiseBurst(3200, 0.05, 0.08)
  }

  reveal() {
    this.fmTone(783.99, 0.3, 0.22, 2.99, 2.6)
    this.fmTone(1046.5, 0.35, 0.18, 2.99, 2.4, 0.12)
  }

  deny() {
    this.tone(150, 120, 0.09, 'square', 0.1)
  }

  uiClick() {
    this.tone(620, 480, 0.06, 'sine', 0.22)
  }

  uiEnter() {
    this.tone(520, 860, 0.09, 'sine', 0.25)
  }

  uiBack() {
    this.tone(520, 320, 0.08, 'sine', 0.22)
  }

  uiReset() {
    this.tone(440, 440, 0.05, 'triangle', 0.25)
    this.tone(440, 440, 0.05, 'triangle', 0.25, 0.07)
  }

  win() {
    const notes = [523.25, 659.25, 783.99, 1046.5]
    notes.forEach((f, i) => this.fmTone(f, 0.5, 0.26, 2.99, 2.6, i * 0.11))
    this.fmTone(1046.5, 1.0, 0.24, 2.99, 2.2, 0.46)
    this.tone(130.81, 130.81, 0.9, 'sine', 0.16, 0.46)
  }

  reward() {
    const notes = [880, 1174.66, 1318.51, 1760]
    notes.forEach((f, i) => this.fmTone(f, 0.13, 0.2, 2, 2.2, i * 0.05))
  }
}

export const sfx = new Sfx()
