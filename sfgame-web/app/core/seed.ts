// 独立成叶子模块：worker 取种子时不牵入全部关卡文本

export function fnv1a(text: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

export function levelSeed(id: string, salt = 0): number {
  return (fnv1a(id) ^ salt) >>> 0
}
