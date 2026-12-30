export interface PerfSample {
  tickMs: number
  drawMs: number
  draws: number
  triangles: number
  tier: number
  dpr: number
}

export interface PerfRecorder {
  record(sample: PerfSample): void
}
