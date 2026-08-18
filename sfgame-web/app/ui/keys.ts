export interface KeyHandlers {
  pause(): void
  speedDown(): void
  speedUp(): void
  restart(): void
  mute(): void
  back(): void
  undo(): void
  redo(): void
  sourceDown(digit: 1 | 2): void
  sourceUp(digit: 1 | 2): void
}

function isEditOrigin(e: KeyboardEvent): boolean {
  const origin = e.composedPath()[0]
  if (!(origin instanceof Element)) return false
  const tag = origin.tagName
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    (origin instanceof HTMLElement && origin.isContentEditable)
  )
}

function isButtonOrigin(e: KeyboardEvent): boolean {
  const origin = e.composedPath()[0]
  return origin instanceof Element && origin.tagName === 'BUTTON'
}

export function setupKeys(handlers: KeyHandlers, isGameScreen: () => boolean): () => void {
  const onKeyDown = (e: KeyboardEvent) => {
    if (isEditOrigin(e)) return
    if (e.isComposing || e.repeat) return
    const mod = e.ctrlKey || e.metaKey
    const code = e.code
    if (mod) {
      if (!e.altKey) {
        if (code === 'KeyZ' && !e.shiftKey) handlers.undo()
        else if (code === 'KeyZ' && e.shiftKey) handlers.redo()
        else if (code === 'KeyY') handlers.redo()
      }
      return
    }
    if (code === 'Escape') {
      handlers.back()
      return
    }
    if (!isGameScreen()) return
    switch (code) {
      case 'Space':
        if (isButtonOrigin(e)) break
        handlers.pause()
        break
      case 'KeyP':
        handlers.pause()
        break
      case 'KeyR':
        handlers.restart()
        break
      case 'KeyM':
        handlers.mute()
        break
      case 'BracketLeft':
        handlers.speedDown()
        break
      case 'BracketRight':
        handlers.speedUp()
        break
      case 'Digit1':
      case 'Numpad1':
        handlers.sourceDown(1)
        break
      case 'Digit2':
      case 'Numpad2':
        handlers.sourceDown(2)
        break
    }
  }
  const onKeyUp = (e: KeyboardEvent) => {
    if (isEditOrigin(e)) return
    const code = e.code
    if (code === 'Digit1' || code === 'Numpad1') handlers.sourceUp(1)
    else if (code === 'Digit2' || code === 'Numpad2') handlers.sourceUp(2)
  }
  const onPointerBlur = (e: MouseEvent) => {
    if (e.detail === 0) return
    const origin = e.composedPath()[0]
    if (origin instanceof HTMLButtonElement) origin.blur()
  }
  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('keyup', onKeyUp)
  window.addEventListener('click', onPointerBlur, true)
  return () => {
    window.removeEventListener('keydown', onKeyDown)
    window.removeEventListener('keyup', onKeyUp)
    window.removeEventListener('click', onPointerBlur, true)
  }
}
