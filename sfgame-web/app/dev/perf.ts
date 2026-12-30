import { LitElement, css, html } from 'lit'
import { customElement } from 'lit/decorators.js'

export interface PerfSample {
  tickMs: number
  drawMs: number
  draws: number
  triangles: number
  tier: number
  dpr: number
}

const WINDOW = 90
const THROTTLE_MS = 1000 / 24
const FRAME_BUDGET_MS = 1000 / 60

interface FrameSample {
  interval: number
  tick: number
  draw: number
}

@customElement('sf-perf')
export class SfPerf extends LitElement {
  private samples: FrameSample[] = []
  private lastAt = 0
  private lastRefresh = 0
  private last: PerfSample | null = null
  private fps = 'sampling…'
  private p95 = '—'
  private max = '—'
  private tick = '—'
  private draw = '—'
  private load = '—'
  private draws = '—'
  private tris = '—'
  private tier = '—'
  private dpr = '—'

  static styles = css`
    :host {
      display: block;
      color-scheme: light;
      font-variant-ligatures: no-common-ligatures;
      font-variant-numeric: lining-nums tabular-nums;
    }

    .lines {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 0.0625rem var(--s3);
      padding: var(--s1) var(--s2);
      user-select: all;
    }

    .cell {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: var(--s1);
      min-width: 0;
      font-size: 0.8125rem;
      line-height: 1.5;
    }

    .cell .k {
      opacity: 0.55;
      white-space: nowrap;
    }

    .cell .v {
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }

    .divider {
      height: 1px;
      margin: var(--s1) 0 0.0625rem;
      background: var(--dev-hairline);
    }
  `

  record(sample: PerfSample) {
    this.last = sample
    const now = performance.now()
    if (this.lastAt > 0) {
      this.samples.push({
        interval: now - this.lastAt,
        tick: sample.tickMs,
        draw: sample.drawMs,
      })
      if (this.samples.length > WINDOW) this.samples.shift()
    }
    this.lastAt = now
    if (now - this.lastRefresh >= THROTTLE_MS && this.samples.length > 0) this.refresh(now)
  }

  private cell(k: string, v: string) {
    return html`<div class="cell"><span class="k">${k}</span><span class="v">${v}</span></div>`
  }

  protected override render() {
    return html`
      <div class="lines">
        ${this.cell('fps', this.fps)} ${this.cell('p95', this.p95)} ${this.cell('max', this.max)}
        ${this.cell('tick', this.tick)} ${this.cell('draw', this.draw)} ${this.cell('load', this.load)}
        ${this.cell('calls', this.draws)} ${this.cell('tris', this.tris)} ${this.cell('tier', this.tier)}
        ${this.cell('dpr', this.dpr)}
      </div>
      <div class="divider"></div>
    `
  }

  private refresh(now: number) {
    this.lastRefresh = now
    const n = this.samples.length
    const sorted = this.samples.map((s) => s.interval).sort((a, b) => a - b)
    const p = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))].toFixed(1)
    const mean = sorted.reduce((s, v) => s + v, 0) / n
    this.fps = mean > 0 ? (1000 / mean).toFixed(0) : '—'
    this.p95 = `${p(0.95)}ms`
    this.max = `${sorted[sorted.length - 1].toFixed(1)}ms`
    let tickSum = 0
    let drawSum = 0
    for (const s of this.samples) {
      tickSum += s.tick
      drawSum += s.draw
    }
    const tickAvg = tickSum / n
    const drawAvg = drawSum / n
    this.tick = `${tickAvg.toFixed(2)}ms`
    this.draw = `${drawAvg.toFixed(2)}ms`
    this.load = `${Math.round(((tickAvg + drawAvg) / FRAME_BUDGET_MS) * 100)}%`
    const last = this.last
    this.draws = last ? String(last.draws) : '—'
    this.tris = last ? `${(last.triangles / 1000).toFixed(0)}k` : '—'
    this.tier = last ? String(last.tier) : '—'
    this.dpr = last ? last.dpr.toFixed(1) : '—'
    this.requestUpdate()
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'sf-perf': SfPerf
  }
}
