// 世界 → 网格的唯一约定：格心采样，钳位保证双线性恒有四邻，域外取边缘值。
// 碰撞面、流体掩码与可见地表都由它对齐

export function worldToGrid(w: number, cell: number, origin: number): number {
  return w / cell - 0.5 + origin
}

export function clampGrid(g: number, n: number): number {
  if (g < 0) return 0
  if (g > n - 1.001) return n - 1.001
  return g
}
