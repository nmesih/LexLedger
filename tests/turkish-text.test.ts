import test from 'node:test'
import assert from 'node:assert/strict'
import { compareTr, includesTr } from '../src/shared/turkishText'

test('search ignores case for Turkish letters', () => {
  assert.equal(includesTr('Çağla Örnek', 'çağla'), true)
  assert.equal(includesTr('Şule Kurgu', 'ŞULE'), true)
  assert.equal(includesTr('İstanbul 4. İş Mahkemesi', 'istanbul'), true)
  assert.equal(includesTr('İstanbul 4. İş Mahkemesi', 'ISTANBUL'), true)
  assert.equal(includesTr('Işık Ltd.', 'IŞIK'), true)
})

test('search does not match unrelated text and tolerates missing values', () => {
  assert.equal(includesTr('Zeki Deneme', 'çağla'), false)
  assert.equal(includesTr(null, 'a'), false)
  assert.equal(includesTr(undefined, ''), true)
})

test('names sort in Turkish alphabetical order', () => {
  const sorted = ['Zeki', 'Şule', 'Çağla', 'İsmail', 'Ahmet', 'Can', 'Işık', 'Selin'].sort(compareTr)
  assert.deepEqual(sorted, ['Ahmet', 'Can', 'Çağla', 'Işık', 'İsmail', 'Selin', 'Şule', 'Zeki'])
})
