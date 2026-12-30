import { initLanguage } from './ui/messages.ts'
import { isToyHost } from './toy/sdk.ts'
import type { UnsupportedReason } from './ui/unsupported.ts'

async function unavailable(reason: UnsupportedReason, message = '') {
  await import('./ui/unsupported.ts')
  const el = document.createElement('sf-unsupported')
  el.reason = reason
  el.message = message
  document.body.replaceChildren(el)
}

async function start() {
  initLanguage()
  if (typeof WebAssembly === 'undefined') return unavailable('wasm')
  const { LEVELS, LEVEL_ERRORS } = await import('./game/levels.ts')
  if (!LEVELS.length) return unavailable('fatal', LEVEL_ERRORS.join('\n'))
  await import('./app.ts')
  document.body.replaceChildren(document.createElement('sf-app'))
  if (!isToyHost() && location.hostname === 'sf.game.shao.fun') {
    await import('./ui/migrate-notice.ts')
    document.body.append(document.createElement('sf-migrate'))
  }
}

await start().catch((error: unknown) => unavailable('fatal', error instanceof Error ? error.message : String(error)))
