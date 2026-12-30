// 本机存储的唯一出入口：同一前缀便于整体列出与清除；隐私模式下读写会抛，一律当作没有
import { name } from '../../package.json'

export interface KeyValueStore {
  get(key: string): string | null
  set(key: string, value: string): void
  remove(key: string): void
}

const PREFIX = `${name}.`

const attempt = <T>(run: () => T, otherwise: T): T => {
  try {
    return run()
  } catch {
    return otherwise
  }
}

export const store: KeyValueStore & { keys(): string[] } = {
  get: (key) => attempt(() => localStorage.getItem(PREFIX + key), null),
  set: (key, value) => attempt(() => localStorage.setItem(PREFIX + key, value), undefined),
  remove: (key) => attempt(() => localStorage.removeItem(PREFIX + key), undefined),
  keys: () =>
    attempt(
      () =>
        Object.keys(localStorage)
          .filter((k) => k.startsWith(PREFIX))
          .map((k) => k.slice(PREFIX.length))
          .sort(),
      [],
    ),
}
