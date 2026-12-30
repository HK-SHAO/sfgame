import { isToyHost, toyNavigateVideo } from '../toy/sdk.ts'

export const TOY_URL = 'https://www.bilibili.com/toy/sf/index.html'
const BVID = 'BV1RMgW6nE72'
export const PROMO_VIDEO_URL = `https://www.bilibili.com/video/${BVID}/`

export function onPromoClick(e: MouseEvent) {
  if (!isToyHost()) return
  e.preventDefault()
  void toyNavigateVideo(BVID).then((ok) => {
    if (!ok) window.open(PROMO_VIDEO_URL, '_blank', 'noopener')
  })
}
