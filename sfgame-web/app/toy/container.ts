import { toyQuery, toySdk } from './sdk.ts'

export function watchContainer(changed: (state: ToySDK.Container) => void, close: () => void) {
  const release: Array<() => void> = []
  let alive = true
  let generation = 0
  const accept = (state: ToySDK.Container) => {
    if (!alive || !state || typeof state !== 'object') return
    generation++
    changed(state)
  }
  const refresh = async () => {
    const id = ++generation
    const state = await toyQuery((sdk) => sdk.getContainerState!(), 3500)
    if (id === generation && state) accept(state)
  }
  void toySdk().then((sdk) => {
    if (!alive || !sdk) return
    if (sdk.getContainerState) void refresh()
    for (const subscribe of [
      () => sdk.onContainerChange?.(accept),
      () =>
        sdk.onPageClose?.(() => {
          if (alive) close()
        }),
    ]) {
      try {
        const off = subscribe()
        if (typeof off === 'function') release.push(off)
      } catch {}
    }
  })
  return {
    refresh,
    dispose() {
      alive = false
      for (const off of release.splice(0))
        try {
          off()
        } catch {}
    },
  }
}

// 视频有声播放时只让出背景音乐，不改播放器或玩家的静音偏好。
export function watchPlayerAudio(changed: (audible: boolean) => void) {
  let active = true
  let audible: boolean | undefined
  let off: (() => void) | undefined
  const accept = (state: ToySDK.PlayerState) => {
    if (!active || typeof state?.playing !== 'boolean' || typeof state.muted !== 'boolean') return
    const next = state.playing && !state.muted
    if (audible === next) return
    audible = next
    changed(next)
  }
  void toySdk().then(async (sdk) => {
    if (!active || !sdk?.onPlayerChange) return
    try {
      off = sdk.onPlayerChange(accept)
    } catch {
      return
    }
    if (!sdk.getPlayerState || audible !== undefined) return
    const initial = await toyQuery((t) => t.getPlayerState!(), 3500)
    if (audible === undefined && initial) accept(initial)
  })
  return () => {
    active = false
    try {
      off?.()
    } catch {}
    if (audible) changed(false)
  }
}
