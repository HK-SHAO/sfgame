// 只在 Toy 宿主内加载 SDK；任何失败都静默降级

const SDK_URL = 'https://s1.hdslb.com/bfs/seed/toy/app/sdk/toy-sdk.js'

const LOAD_TIMEOUT_MS = 8000
// 含 SDK 首次加载
const QUERY_TIMEOUT_MS = 10000

// `?toy` 供本地联调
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
  if (window.toy) return Promise.resolve(window.toy)
  loadPromise ??= loadSdk().catch(() => null)
  return loadPromise
}

function loadSdk(): Promise<ToySDK.Toy | null> {
  return new Promise((resolve) => {
    let settled = false
    let timer = 0
    const finish = (v: ToySDK.Toy | null) => {
      if (!settled) {
        settled = true
        clearTimeout(timer)
        resolve(v)
      }
    }
    const el = document.createElement('script')
    el.src = SDK_URL
    el.async = true
    el.onload = () => finish(window.toy ?? null)
    el.onerror = () => finish(null)
    timer = window.setTimeout(() => finish(window.toy ?? null), LOAD_TIMEOUT_MS)
    document.head.appendChild(el)
  })
}

export async function toyCall<T>(call: (toy: ToySDK.Toy) => Promise<T>, retryRead = false): Promise<T | null> {
  try {
    const sdk = await toySdk()
    if (!sdk) return null
    try {
      return await call(sdk)
    } catch (error) {
      if (!retryRead || !/\b307044\b/.test(String(error))) return null
      await new Promise((resolve) => setTimeout(resolve, 1000))
      return await call(sdk)
    }
  } catch {
    return null
  }
}

// 画面在等结果的只读查询：宿主可能永不应答，限时后按失败处理。会弹授权框的调用不适用
export async function toyQuery<T>(
  call: (toy: ToySDK.Toy) => Promise<T>,
  withinMs = QUERY_TIMEOUT_MS,
): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), withinMs)
  })
  try {
    return await Promise.race([toyCall(call, withinMs > 1000), timeout])
  } finally {
    clearTimeout(timer)
  }
}

// 须在用户手势内调用；返回 false 时调用方回落为普通链接
export async function toyNavigateVideo(bvid: string): Promise<boolean> {
  return await toyCall((t) => t.navigate({ type: 'video', id: bvid })).then((r) => r !== null)
}

export async function toyNavigateSpace(uid: string): Promise<boolean> {
  return await toyCall((t) => t.navigate({ type: 'space', id: uid })).then((r) => r !== null)
}
