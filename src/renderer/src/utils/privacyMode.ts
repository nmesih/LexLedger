/**
 * Privacy mode: one app-wide, remembered switch that hides money amounts.
 */
const STORAGE_KEY = 'lexledger_amounts_visible'

export const MASKED_AMOUNT = '•••••• ₺'

export interface PrivacyStore {
  isMasked: () => boolean
  subscribe: (listener: () => void) => () => void
  toggle: () => void
}

export function createPrivacyStore(storage: Pick<Storage, 'getItem' | 'setItem'>): PrivacyStore {
  const listeners = new Set<() => void>()
  let masked = true
  try {
    masked = storage.getItem(STORAGE_KEY) !== 'true'
  } catch {
    // Unreadable storage: stay hidden
  }

  return {
    isMasked: () => masked,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    toggle: () => {
      masked = !masked
      try {
        storage.setItem(STORAGE_KEY, String(!masked))
      } catch {
        // Still applies for this session
      }
      listeners.forEach((listener) => listener())
    }
  }
}

/** Card colour and caption of a net result; reveals nothing about its sign while hidden. */
export function netResultDisplay(
  net: number,
  masked: boolean,
  labels: { profit: string; loss: string }
): { color: 'gold' | 'red'; subtitle: string } {
  if (masked) return { color: 'gold', subtitle: 'Tahsilat ile gider farkı' }
  return net >= 0 ? { color: 'gold', subtitle: labels.profit } : { color: 'red', subtitle: labels.loss }
}
