// FNV-1a 32bit：文本 → u32。关卡内容 hash（progress 绑定）与装饰种子共用同一实现。
// 独立叶子模块：sim worker 取 levelSeed 时不拉进 levels.ts（携带全部关卡文本与解析链）

export function fnv1a(text: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

// 装饰种子：slug 哈希 + 盐（云与粒子以不同盐派生，同关可复现、互不串号）
export function levelSeed(id: string, salt = 0): number {
  return (fnv1a(id) ^ salt) >>> 0
}
