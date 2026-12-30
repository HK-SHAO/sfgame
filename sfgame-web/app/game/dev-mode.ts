import { store } from '../core/store.ts'

export const loadDev = (): boolean => store.get('dev') === '1'

export function saveDev(on: boolean): void {
  if (on) store.set('dev', '1')
  else store.remove('dev')
}
