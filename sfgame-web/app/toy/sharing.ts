import { toyCommand, toyQuery } from './sdk.ts'

export function qrImage(raw: unknown) {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 5 * 1024 * 1024) return null
  const match = /^(?:data:image\/(png|jpeg|webp);base64,)?([a-zA-Z0-9+/]+=*)$/.exec(raw)
  if (!match) return null
  return 'data:image/' + (match[1] ?? 'png') + ';base64,' + match[2]
}

export async function albumSupport() {
  const current = await toyQuery((sdk) =>
    sdk.saveMediaToAlbum ? sdk.isSupport('saveMediaToAlbum') : Promise.resolve(false),
  )
  if (current === true) return 'media'
  const legacy = await toyQuery((sdk) =>
    sdk.saveImageToAlbum ? sdk.isSupport('saveImageToAlbum') : Promise.resolve(false),
  )
  return legacy === true ? 'image' : null
}

export async function saveCode(image: string, kind: 'media' | 'image') {
  return toyCommand(async (sdk) => {
    if (kind === 'media') await sdk.saveMediaToAlbum!({ type: 'image', base64Data: image })
    else await sdk.saveImageToAlbum!({ base64Data: image })
    return true
  }, 30000)
}
