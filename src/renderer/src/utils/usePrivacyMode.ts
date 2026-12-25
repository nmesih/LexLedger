import { useSyncExternalStore } from 'react'
import { createPrivacyStore } from './privacyMode'

const store = createPrivacyStore(window.localStorage)

export function usePrivacyMode(): { isMasked: boolean; toggleMask: () => void } {
  return { isMasked: useSyncExternalStore(store.subscribe, store.isMasked), toggleMask: store.toggle }
}
