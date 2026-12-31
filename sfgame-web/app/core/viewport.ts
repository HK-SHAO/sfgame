export interface Insets {
  top: number
  right: number
  bottom: number
  left: number
}

export const NO_INSETS: Readonly<Insets> = { top: 0, right: 0, bottom: 0, left: 0 }

export interface ViewSize {
  width: number
  height: number
}

const positive = (n?: number) => (typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : 0)

export function hostInsets(screen: ViewSize, area?: Partial<Insets>, viewport?: Partial<ViewSize>): Insets {
  const { width, height } = screen
  const w = positive(viewport?.width)
  const h = positive(viewport?.height)
  // 旋转时容器事件与浏览器 resize 先后不定，不能把竖屏顶栏套在横屏上。
  if (w && h && (w - h) * (width - height) < 0) return NO_INSETS
  const edge = (n: number | undefined, size: number, reported: number) => {
    const px = Math.ceil(positive(n) * Math.min(1, size / (reported || size)))
    return px < size / 2 ? px : 0
  }
  return {
    top: edge(area?.top, height, h),
    bottom: edge(area?.bottom, height, h),
    left: edge(area?.left, width, w),
    right: edge(area?.right, width, w),
  }
}

export function mergeInsets(...areas: Readonly<Insets>[]): Insets {
  const out = { ...NO_INSETS }
  for (const area of areas)
    for (const side of ['top', 'bottom', 'left', 'right'] as const)
      out[side] = Math.max(out[side], positive(area[side]))
  return out
}
