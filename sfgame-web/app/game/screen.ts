import { resolveLevel } from './levels.ts'
import type { AppView, LvValue } from './state.ts'
import { urlState } from './state.ts'
import type { LevelDef, SourcePlacement } from './types.ts'

export type Screen = 'title' | 'game' | AppView

export interface ScreenState {
  screen: Screen
  level: LevelDef | undefined
  sources: SourcePlacement[]
}

// v 优先于 lv
export function deriveScreen(v: AppView, lv: LvValue, sources: SourcePlacement[]): ScreenState {
  if (v !== 'title') return { screen: v, level: undefined, sources }
  const level = lv === null ? undefined : resolveLevel(lv)
  if (!level) return { screen: 'title', level: undefined, sources }
  return { screen: 'game', level, sources }
}

// cleanup 只在外部 URL 变化时开启：本地写入经微任务落地，此刻清理会把 push 批改成 replace
export function screenFromUrl(cleanup = false): ScreenState {
  const s = deriveScreen(urlState.get('v'), urlState.get('lv'), urlState.get('s'))
  if (cleanup && s.screen === 'title' && urlState.has('lv')) {
    urlState.clear('lv', { replace: true })
  }
  return s
}
