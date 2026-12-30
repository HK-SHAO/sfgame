// 可用积分 = 互动数 − 已解锁数；解锁只增不减

import { store } from '../core/store.ts'
import { BUILTIN_LEVEL_IDS } from '../game/levels.ts'

const VERSION = 1
const STORAGE_KEY = `unlocks.v${VERSION}`

export class UnlockStore {
  private ids = new Set<string>()
  private listeners = new Set<() => void>()

  subscribe(cb: () => void) {
    this.listeners.add(cb)
    return () => this.listeners.delete(cb)
  }

  constructor(raw: string | null, builtin?: ReadonlySet<string>) {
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
      if (typeof id === 'string' && (!builtin || builtin.has(id))) this.ids.add(id)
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
    if (!Number.isSafeInteger(engagePoints) || engagePoints - this.ids.size < 1) return false
    this.ids.add(id)
    for (const listener of this.listeners) listener()
    return true
  }

  // 不校验积分：别的设备已解锁过
  addFromCloud(id: string): boolean {
    if (this.ids.has(id)) return false
    this.ids.add(id)
    for (const listener of this.listeners) listener()
    return true
  }

  snapshot(): string[] {
    return [...this.ids]
  }

  serialize(): string {
    return JSON.stringify({ v: VERSION, ids: [...this.ids] })
  }
}

export const unlocks = new UnlockStore(store.get(STORAGE_KEY), BUILTIN_LEVEL_IDS)

export function commitUnlock(id: string, engagePoints: number): boolean {
  if (!BUILTIN_LEVEL_IDS.has(id) || !unlocks.tryAdd(id, engagePoints)) return false
  store.set(STORAGE_KEY, unlocks.serialize())
  return true
}

export function commitCloudUnlocks(): void {
  store.set(STORAGE_KEY, unlocks.serialize())
}
