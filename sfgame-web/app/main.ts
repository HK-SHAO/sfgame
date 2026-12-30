import { isToyHost } from './toy/sdk.ts'
import type { UnsupportedReason } from './ui/unsupported.ts'

const missing = (): UnsupportedReason | null => {
  if (typeof WebAssembly === 'undefined') return 'wasm'
  if (!document.createElement('canvas').getContext('webgl2')) return 'webgl'
  return null
}

const reason = missing()

if (reason) {
  await import('./ui/unsupported.ts')
  const el = document.createElement('sf-unsupported')
  el.reason = reason
  document.body.replaceChildren(el)
} else {
  await import('./ui/app.ts')
  document.body.replaceChildren(document.createElement('sf-app'))
  if (!isToyHost()) {
    await import('./ui/migrate-notice.ts')
    document.body.append(document.createElement('sf-migrate'))
  }
}
