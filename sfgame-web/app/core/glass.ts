// 界面与渲染之间的玻璃协议：界面每帧把可见面板写进定长缓冲，渲染层一次实例化绘制
export const PANE_MAX = 32
export const PANE_FLOATS = 16

// 每块 16 个浮点，长度单位 CSS px：
// [中心 x, y, 半宽, 半高] [圆角, 显现度, 染色强度, 浮起] [染色 rgb, 光斑半径] [光斑 x, y, 亮度, 白光]
export interface GlassSheet {
  data: Float32Array
  count: number
  // 弹窗打开时场景压暗的程度 0..1；玻璃取的仍是未压暗的画面，故弹窗始终明亮
  dim: number
}
