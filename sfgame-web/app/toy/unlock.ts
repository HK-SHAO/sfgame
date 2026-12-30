// 可用积分 = 互动数 − 已解锁数；解锁只增不减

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

  tryAdd(id: string, engagePoints: number): boolean {
    if (this.ids.has(id)) return false
    if (engagePoints - this.ids.size < 1) return false
    this.ids.add(id)
    return true
  }

  // 不校验积分：别的设备已解锁过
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
      } catch {}
    },
  }
}

const storage = createBrowserStorage()
export const unlocks = new UnlockStore(storage.get())

export function commitUnlock(id: string, engagePoints: number): boolean {
  if (!unlocks.tryAdd(id, engagePoints)) return false
  storage.set(unlocks.serialize())
  return true
}

export function commitCloudUnlocks(): void {
  storage.set(unlocks.serialize())
}
