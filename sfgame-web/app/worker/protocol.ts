// 每条消息带 epoch，换关后旧关的在途消息一律丢弃
import type { SourceKind } from '../sim/types.ts'
import type { FanDef, FeatherDef, HudState, LevelJson, RingDef, SourcePlacement } from '../game/types.ts'
import { TRAIL_LEN } from '../sim/tracers.ts'

export const TRACER_COUNT = 400

// 示踪纹理行布局：texel 0 = (点数, 头点 alpha, 0, 0)，texel 1..n = (x, y, alpha, 0) 由旧到新，末点为头
export const TRACER_TEX_W = TRAIL_LEN + 2

// 场纹理 RGBA8 编码：RG = 速度（含环境风）线性，B = 总温度带符号开方（低温差处保精度），A = 0/255 固体/空气
export const FIELD_VEL_SCALE = 8
export const FIELD_TEMP_MAX = 9

export interface GoalView {
  x: number
  r: number
  anchorY: number
}

export interface SourceView {
  id: number
  kind: SourceKind
  x: number
  y: number
}

export interface BalloonView {
  x: number
  y: number
  ax: number
  ay: number
  r: number
  alive: boolean
}

export interface TerrainTransfer {
  nx: number
  ny: number
  cell: number
  origin: number
  field: Float32Array
}

export interface LevelView {
  terrain: TerrainTransfer
  world: { w: number; h: number }
  goals: GoalView[]
  fixedSources: SourceView[]
  fans: FanDef[]
  rings: RingDef[]
  feathers: FeatherDef[]
}

export interface FrameSnapshot {
  time: number
  extra: number
  phase: 'playing' | 'won'
  plane: { x: number; y: number; vx: number; vy: number; angle: number }
  sources: SourceView[]
  visited: boolean[]
  feathers: boolean[]
  balloons: BalloonView[]
  goalsRevealed: boolean
  // 每朵云 4 个浮点：x, y, 半径, alpha
  clouds: Float32Array
  // 每点 3 个浮点：x, y, 写入时刻
  planeTrail: Float32Array
  wind: { field: number; rel: number }
}

// 离散事件：随帧下发，保证与画面同帧
export type SimCue =
  | { k: 'goal'; i: number; won: boolean }
  | { k: 'feather'; i: number; n: number }
  | { k: 'ring'; i: number }
  | { k: 'pop'; i: number }
  | { k: 'reveal' }
  | { k: 'land'; speed: number }
  | { k: 'lost' }

export type SimRequest = { epoch: number } & (
  | { t: 'load'; json: LevelJson; unlimited: boolean; sources: SourcePlacement[] }
  // 用完的帧缓冲随步进请求归还，稳态零分配
  | { t: 'step'; n: number; recycle: ArrayBuffer[] }
  | { t: 'place'; x: number; y: number; kind: SourceKind; clientX: number; clientY: number }
  | { t: 'remove'; id: number }
  | { t: 'sources'; list: SourcePlacement[] }
  | { t: 'restart' }
  | { t: 'pause'; v: boolean }
)

export type SimEvent = { epoch: number } & (
  | { t: 'ready'; level: LevelView }
  | {
      t: 'frame'
      steps: number
      tickMs: number
      snapshot: FrameSnapshot
      cues: SimCue[]
      field: Uint8Array
      tracers: Float32Array
    }
  | { t: 'hud'; state: HudState }
  | { t: 'placed'; kind: SourceKind; x: number; y: number }
  | { t: 'removed' }
  | { t: 'deny'; kind: SourceKind; clientX: number; clientY: number }
  | { t: 'sources'; list: SourcePlacement[] }
  | { t: 'fatal'; message: string }
)
