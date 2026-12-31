import { hostInsets, mergeInsets, NO_INSETS, type Insets } from '../core/viewport.ts'
import { watchContainer } from '../toy/container.ts'
import { isToyHost, toyCommand, toyQuery } from '../toy/sdk.ts'

export interface DisplayState {
  safe: Insets
  fullscreen: boolean
  canExpand: boolean
  canRotate: boolean
  landscapeLock: boolean
  stack: boolean
  tight: boolean
  narrow: boolean
}

export const defaultDisplay: DisplayState = {
  safe: NO_INSETS,
  fullscreen: false,
  canExpand: false,
  canRotate: false,
  landscapeLock: false,
  stack: false,
  tight: false,
  narrow: false,
}

export function bindViewport(changed: (state: DisplayState) => void, close: () => void) {
  const root = document.documentElement
  const probe = document.createElement('div')
  probe.className = 'safe-probe'
  document.body.append(probe)
  const vv = window.visualViewport
  const toy = isToyHost()
  let state: Partial<ToySDK.Container> | undefined
  let orientation = 0
  let alive = true
  let frame = 0
  let native = false
  let landscapeLock = false
  let pending = false
  const measure = () => {
    frame = 0
    if (!alive) return
    const width = document.body.clientWidth
    const height = document.body.clientHeight
    if (!width || !height) return
    const direction = Math.sign(width - height)
    if (toy && orientation && direction && orientation !== direction) void host.refresh()
    if (direction) orientation = direction
    const css = getComputedStyle(probe)
    const system = {
      top: parseFloat(css.paddingTop),
      bottom: parseFloat(css.paddingBottom),
      left: parseFloat(css.paddingLeft),
      right: parseFloat(css.paddingRight),
    }
    const visible =
      vv && Math.abs(vv.scale - 1) < 0.01 && vv.width > 0 && vv.height > 0
        ? {
            left: vv.offsetLeft,
            top: vv.offsetTop,
            right: width - vv.offsetLeft - vv.width,
            bottom: height - vv.offsetTop - vv.height,
          }
        : NO_INSETS
    const insets = hostInsets({ width, height }, state?.safeArea, state?.viewport)
    const safe = mergeInsets(system, visible, insets)
    for (const side of ['top', 'right', 'bottom', 'left'] as const)
      root.style.setProperty('--safe-' + side[0], Math.ceil(safe[side]) + 'px')
    const usableW = width - safe.left - safe.right
    const usableH = height - safe.top - safe.bottom
    const tight = usableH < 310 || (usableW < 460 && usableH < 490)
    const narrow = usableW < 590
    root.toggleAttribute('data-stack', usableW < 700)
    root.toggleAttribute('data-tight', tight)
    changed({
      safe,
      tight,
      narrow,
      stack: usableW < 700,
      fullscreen: toy ? state?.immersive === true : !!document.fullscreenElement,
      canExpand: toy ? native : !!document.fullscreenEnabled,
      canRotate: native,
      landscapeLock,
    })
  }
  const schedule = () => {
    if (alive && !frame) frame = requestAnimationFrame(measure)
  }
  const host = watchContainer((value) => {
    state = value
    schedule()
  }, close)
  if (toy)
    void toyQuery((sdk) => (sdk.setContainerMode ? sdk.isSupport('setContainerMode') : Promise.resolve(false))).then(
      (ok) => {
        native = ok === true
        schedule()
      },
    )
  const restore = (e: PageTransitionEvent) => {
    schedule()
    if (toy && e.persisted) void host.refresh()
  }
  const observer = new ResizeObserver(schedule)
  observer.observe(document.body)
  observer.observe(probe, { box: 'border-box' })
  window.addEventListener('resize', schedule)
  window.addEventListener('pageshow', restore)
  vv?.addEventListener('resize', schedule)
  vv?.addEventListener('scroll', schedule)
  document.addEventListener('fullscreenchange', schedule)
  measure()
  return {
    async toggle(rotate: boolean) {
      if (pending) return true
      pending = true
      try {
        if (toy) {
          if (!native) return false
          const before = state
          const mode: ToySDK.Mode = rotate
            ? { orientation: landscapeLock ? 'auto' : 'landscape' }
            : { immersive: !state?.immersive }
          const ok = await toyCommand(async (sdk) => {
            await sdk.setContainerMode!(mode)
            return true
          }, 5000)
          if (!ok || !alive) return false
          if (rotate) landscapeLock = !landscapeLock
          else if (state === before) state = { ...state, immersive: mode.immersive }
          void host.refresh()
        } else if (document.fullscreenElement) await document.exitFullscreen()
        else await root.requestFullscreen()
        schedule()
        return true
      } catch {
        return false
      } finally {
        pending = false
      }
    },
    dispose() {
      alive = false
      host.dispose()
      observer.disconnect()
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', schedule)
      window.removeEventListener('pageshow', restore)
      vv?.removeEventListener('resize', schedule)
      vv?.removeEventListener('scroll', schedule)
      document.removeEventListener('fullscreenchange', schedule)
      probe.remove()
    },
  }
}
