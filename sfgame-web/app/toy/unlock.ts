// 积分解锁关卡的本地持久化（与 progress.ts 同源模式：带版本、解析容错、损坏回空）。
// 只记「已用积分解锁的内置关卡 id」——解锁数即已消耗积分（每关 1 分），积分守恒：
//   可用积分 = 已完成互动数（engage.ts）− 解锁数（本 store 的 size）。
// 不另存积分账户：解锁记录单调不回退，玩家取消互动后互动数回退、可用积分相应下降是平台事实。

import { name } from '../../package.json'

const VERSION = 1
const STORAGE_KEY = `${name}.unlocks.v${VERSION}`

export class UnlockStore {
  private ids = new Set<string>()

  constructor(raw: string | null) {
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

  get size(): number {
    return this.ids.size
  }

  // 原子解锁：已解锁 / 积分不足（engagePoints ≤ 已解锁数）一律拒绝，
  // 每个互动只被消耗一次，无法重复消耗或无限解锁。返回是否实际新增
  tryAdd(id: string, engagePoints: number): boolean {
    if (this.ids.has(id)) return false
    if (engagePoints - this.ids.size < 1) return false
    this.ids.add(id)
    return true
  }

  // 云档合并专用：纯添加不校验积分（解锁记录单调不回退——玩家在别的设备解锁过，本地不应因
  // 当前积分不足而拒绝）。已存在返回 false。返回是否实际新增
  addFromCloud(id: string): boolean {
    if (this.ids.has(id)) return false
    this.ids.add(id)
    return true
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

// 解锁唯一入口：判定与落盘原子内聚（tryAdd），杜绝「判定→落盘」两段式被绕过
export function commitUnlock(id: string, engagePoints: number): boolean {
  if (!unlocks.tryAdd(id, engagePoints)) return false
  storage.set(unlocks.serialize())
  return true
}

// 云档合并落盘：sync.ts 并集合并后调用（本地单调保留云档解锁记录）
export function commitCloudUnlocks(): void {
  storage.set(unlocks.serialize())
}
