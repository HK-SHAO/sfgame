import type { SourceKind } from '../sim/types.ts'

export interface SourcePlacement {
  x: number
  y: number
  kind: SourceKind
}

interface TideDef {
  period: number
  phase?: number
  ampX?: number
  ampY?: number
}

interface AmbientDef {
  x: number
  y: number
  // 环境温度偏置（热=上升、冷=下沉，经浮力生效；视觉同步着色示踪粒子）
  temp?: number
  tide?: TideDef
}

interface GoalDef {
  x: number
  // 杆底高度，抵达圆在其上 GOAL_LIFT 处；缺省贴地
  y?: number
  r: number
}

// 障碍而非目标：撞入即爆并反推飞机
interface BalloonDef {
  x: number
  y: number
  r: number
}

// 光羽：可选收集物，不影响过关，集齐一枚星
export interface FeatherDef {
  x: number
  y: number
}

// 穿过即改沿 dir 以 power 飞出（弧度，y 向下）
export interface RingDef {
  x: number
  y: number
  dir: number
  power: number
}

export const THEMES = ['dawn', 'ember', 'frost', 'night', 'candy', 'cosmos'] as const
export type ThemeId = (typeof THEMES)[number]

interface FixedSourceDef {
  x: number
  y: number
  kind: SourceKind
  power?: number
}

// 沿 dir 吹风（弧度，0 = +x，y 向下）；给出 swing/period 即摇头
export interface FanDef {
  x: number
  y: number
  dir: number
  power: number
  swing?: number
  period?: number
}

export interface LevelJson {
  $schema?: string
  id: string
  name: string
  tagline: string
  win: { title: string; text: string }
  world: { w: number; h: number; cell: number }
  terrain: { sdf: string }
  budget: { hot: number; cold: number }
  // 可在世界之外出生
  spawn: { x: number; y?: number; vx?: number; vy?: number }
  goals: GoalDef[]
  balloons?: BalloonDef[]
  balloonGate?: boolean
  ambient?: AmbientDef
  fixed?: FixedSourceDef[]
  fans?: FanDef[]
  rings?: RingDef[]
  feathers?: FeatherDef[]
  // 时间星门槛：总耗时 ≤ par 秒
  par?: number
  theme?: ThemeId
  hint?: string
}

export interface Source {
  id: number
  kind: SourceKind
  x: number
  y: number
  power?: number
}

export type LevelDef = Omit<
  LevelJson,
  '$schema' | 'terrain' | 'fixed' | 'fans' | 'balloons' | 'rings' | 'feathers' | 'theme'
> & {
  sdf: (x: number, y: number) => number
  fixed: FixedSourceDef[]
  fans: FanDef[]
  balloons: BalloonDef[]
  rings: RingDef[]
  feathers: FeatherDef[]
  theme: ThemeId
  json: LevelJson
}

export interface HudState {
  phase: 'playing' | 'won'
  hotLeft: number
  coldLeft: number
  time: number
  extra: number
  sources: number
  feathers: number
  paused: boolean
}
