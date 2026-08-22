// 积分解锁关卡的本地持久化（与 progress.ts 同源模式：带版本、解析容错、损坏回空）。
// 只记「已用积分解锁的内置关卡 id」，积分本身不存——积分是互动状态的派生值（engage.ts），
// 玩家取消互动（取关/取消点赞）后积分回退是平台事实，解锁记录保持单调不回退（已解锁不回收）。

import { name } from '../../package.json'

const VERSION = 1
const STORAGE_KEY = `${name}.unlocks.v${VERSION}`

export class UnlockStore {
  private ids: Set<string>

  constructor(raw: string | null) {
    this.ids = new Set()
    if (!raw) return
    let data: unknown
    try {
      data = JSON.parse(raw)
    } catch {
      return
    }
    if (!data || typeof data !== 'object') return
    const d = data as { v?: unknown; ids?: unknown }
    if (d.v !== VERSION || !Array.isArray(d.ids)) return
    for (const id of d.ids) {
      if (typeof id === 'string') this.ids.add(id)
    }
  }

  has(id: string): boolean {
    return this.ids.has(id)
  }

  add(id: string): void {
    this.ids.add(id)
  }

  snapshot(): string[] {
    return [...this.ids]
  }

  serialize(): string {
    return JSON.stringify({ v: VERSION, ids: [...this.ids] })
  }
}

function createBrowserStorage(): { get(): string | null; set(raw: string): void } {
  return {
    get() {
      try {
        return typeof localStorage === 'undefined' ? null : localStorage.getItem(STORAGE_KEY)
      } catch {
        return null
      }
    },
    set(raw) {
      try {
        if (typeof localStorage !== 'undefined') localStorage.setItem(STORAGE_KEY, raw)
      } catch {
        // 隐私模式/存储禁用：静默降级，解锁仅本次会话有效
      }
    },
  }
}

const storage = createBrowserStorage()
export const unlocks = new UnlockStore(storage.get())

// 解锁写入口：扣 1 积分解锁一关（积分是否够由调用方经 engagePoints 判定）。
// 已解锁返回 false（不重复扣）；调用方先判定积分再 commit，返回 true 才落盘
export function commitUnlock(id: string): boolean {
  if (unlocks.has(id)) return false
  unlocks.add(id)
  storage.set(unlocks.serialize())
  return true
}
