import test from 'node:test'
import assert from 'node:assert/strict'
import { createPrivacyStore, netResultDisplay } from '../src/renderer/src/utils/privacyMode'

function memoryStorage(): { getItem: (k: string) => string | null; setItem: (k: string, v: string) => void } {
  const data = new Map<string, string>()
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) }
}

test('amounts are hidden by default', () => {
  assert.equal(createPrivacyStore(memoryStorage()).isMasked(), true)
})

test('the choice is shared with listeners and survives a restart', () => {
  const storage = memoryStorage()
  const store = createPrivacyStore(storage)
  let calls = 0
  const unsubscribe = store.subscribe(() => calls++)
  store.toggle()
  assert.equal(store.isMasked(), false)
  assert.equal(calls, 1)
  assert.equal(createPrivacyStore(storage).isMasked(), false)
  unsubscribe()
  store.toggle()
  assert.equal(calls, 1)
  assert.equal(createPrivacyStore(storage).isMasked(), true)
})

test('unusable storage falls back to hidden amounts', () => {
  const store = createPrivacyStore({
    getItem: () => { throw new Error('blocked') },
    setItem: () => { throw new Error('blocked') }
  })
  assert.equal(store.isMasked(), true)
  store.toggle()
  assert.equal(store.isMasked(), false)
})

test('hidden profit and loss look identical', () => {
  const labels = { profit: 'Kârlı dönem', loss: 'Giderler tahsilatı aştı' }
  assert.deepEqual(netResultDisplay(500, true, labels), netResultDisplay(-500, true, labels))
  assert.deepEqual(netResultDisplay(-500, false, labels), { color: 'red', subtitle: labels.loss })
  assert.deepEqual(netResultDisplay(500, false, labels), { color: 'gold', subtitle: labels.profit })
})
