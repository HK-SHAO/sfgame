import { bootEngine } from './wasm/engine.ts'
import engineUrl from './wasm/sfengine.wasm?url'
import type { UnsupportedReason } from './ui/unsupported.ts'

const fetchBytes = async (url: string) => {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`wasm ${res.status}`)
  return new Uint8Array(await res.arrayBuffer())
}

const showUnsupported = async (reason: UnsupportedReason, message = '') => {
  await import('./ui/unsupported.ts')
  const el = document.createElement('sf-unsupported')
  el.reason = reason
  el.message = message
  document.body.replaceChildren(el)
}

const boot = await bootEngine(() => fetchBytes(engineUrl))

if (boot.ok) {
  await import('./ui/app.ts')
  document.body.replaceChildren(document.createElement('sf-app'))
} else {
  await showUnsupported('wasm', boot.error)
}
