export interface Vec2 {
  x: number
  y: number
}

export type SourceKind = 'hot' | 'cold'

export interface WorldBounds {
  w: number
  h: number
}

// 目标区圆心在地面上的抬升高度（simulation 检测与 render 虚线圆共用）
export const GOAL_LIFT = 2

export const LONG_PRESS_MS = 380

export interface PressVisual {
  kind: 'place' | 'remove'
  // 轻点会放下的源；按满则换成另一种
  source?: SourceKind
  x: number
  y: number
  start: number
  sourceId?: number
}
