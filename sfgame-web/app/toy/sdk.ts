// B站 Toy 平台宿主判定与 SDK 懒加载。SDK 只在 Toy 宿主注入（其他部署零请求），
// 所有能力调用经 toyCall 统一吞错——登录态/环境/网络任何失败都静默降级，绝不破坏游戏。

const SDK_URL = 'https://s1.hdslb.com/bfs/seed/toy/app/sdk/toy-sdk.js'

// SDK 脚本加载兜底超时：弱网下挂起不阻塞 UI（榜单/分享降级为不可用）
const LOAD_TIMEOUT_MS = 8000

// 宿主判定：Toy 页面恒跑在 /toy/<slug>/ 子路径；`?toy` 为本地开发联调后门
export function isToyHost(): boolean {
  if (typeof window === 'undefined') return false
  try {
    const { pathname, search } = window.location
    return pathname.includes('/toy/') || new URLSearchParams(search).has('toy')
  } catch {
    return false
  }
}

let loadPromise: Promise<ToySDK.Toy | null> | null = null

export function toySdk(): Promise<ToySDK.Toy | null> {
  if (!isToyHost()) return Promise.resolve(null)
  loadPromise ??= loadSdk()
  return loadPromise
}

function loadSdk(): Promise<ToySDK.Toy | null> {
  if (window.toy) return Promise.resolve(window.toy)
  return new Promise((resolve) => {
    let settled = false
    const finish = (v: ToySDK.Toy | null) => {
      if (!settled) {
        settled = true
        resolve(v)
      }
    }
    const el = document.createElement('script')
    el.src = SDK_URL
    el.async = true
    el.onload = () => finish(window.toy ?? null)
    el.onerror = () => finish(null)
    document.head.appendChild(el)
    window.setTimeout(() => finish(window.toy ?? null), LOAD_TIMEOUT_MS)
  })
}

// 统一调用契约：SDK 缺失 / 能力 reject / 未登录 / 环境不支持一律落 null，
// 调用方只区分「有值 / 无值」，无需逐点 try/catch
export async function toyCall<T>(call: (toy: ToySDK.Toy) => Promise<T>): Promise<T | null> {
  try {
    const sdk = await toySdk()
    if (!sdk) return null
    return await call(sdk)
  } catch {
    return null
  }
}

// navigate 是唯一端内端外都支持的能力（端内原生跳转、端外新开标签），且必须在用户手势内调用。
// 返回 boolean 供调用方在失败时回落常规链接（toyCall 的 void 成功值为 undefined ≠ null）
export async function toyNavigateVideo(bvid: string): Promise<boolean> {
  return await toyCall((t) => t.navigate({ type: 'video', id: bvid })).then((r) => r !== null)
}

export async function toyNavigateSpace(uid: string): Promise<boolean> {
  return await toyCall((t) => t.navigate({ type: 'space', id: uid })).then((r) => r !== null)
}
