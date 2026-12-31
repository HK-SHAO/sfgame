import { sfx } from './sfx.ts'
import { haptics } from './haptics.ts'
import { bgm } from './bgm.ts'

// 一个操作事件 = 音效 + 震动的固定配对，全应用只在此配对
haptics.muted = sfx.muted
bgm.muted = sfx.muted

// 自动播放策略要求手势内启动；不用 once，首次被拒后下个手势再试
let unlockArmed = false
const unlockAudio = () => {
  sfx.unlock()
  bgm.start(sfx.context)
}

export const fb = {
  unlock() {
    if (unlockArmed) return
    unlockArmed = true
    document.addEventListener('pointerdown', unlockAudio)
    document.addEventListener('pointerup', unlockAudio)
    document.addEventListener('keydown', unlockAudio)
  },

  get muted() {
    return sfx.muted
  },

  toggleMuted(): boolean {
    const m = sfx.toggleMuted()
    haptics.muted = m
    bgm.setMuted(m)
    return m
  },

  uiClick() {
    sfx.uiClick()
  },

  uiEnter() {
    sfx.uiEnter()
  },

  uiBack() {
    sfx.uiBack()
  },

  uiReset() {
    sfx.uiReset()
  },

  grab() {
    sfx.grab()
    haptics.grab()
  },

  placeHot() {
    sfx.placeHot()
    haptics.tap()
  },

  placeCold() {
    sfx.placeCold()
    haptics.tap()
  },

  remove() {
    sfx.remove()
    haptics.tap()
  },

  balloonPop() {
    sfx.balloonPop()
    haptics.pop()
  },

  feather(n: number) {
    sfx.feather(n)
    haptics.tap()
  },

  ring() {
    sfx.ring()
    haptics.pop()
  },

  star(i: number) {
    sfx.star(i)
    haptics.tap()
  },

  reveal() {
    sfx.reveal()
    haptics.reward()
  },

  deny() {
    sfx.deny()
    haptics.deny()
  },

  land(impact: number) {
    if (impact < 0.6) return
    sfx.land(impact)
    haptics.land(impact)
  },

  reward() {
    sfx.reward()
    haptics.reward()
  },

  win() {
    sfx.win()
    haptics.win()
  },

  pause(paused: boolean) {
    sfx.pause(paused)
    haptics.grab()
  },
}
