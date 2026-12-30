import { name } from '../../package.json'

// 键前缀须与 package.json 的 name 一致，存储管理页据此识别
const DEV_KEY = `${name}.dev`

export function loadDev(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(DEV_KEY) === '1'
  } catch {
    return false
  }
}

export function saveDev(on: boolean): void {
  try {
    if (typeof localStorage === 'undefined') return
    if (on) localStorage.setItem(DEV_KEY, '1')
    else localStorage.removeItem(DEV_KEY)
  } catch {}
}
