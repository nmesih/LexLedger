import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Database } from '../src/main/database'
import { emptyToNull } from '../src/renderer/src/utils/formValues'

function withDb(run: (db: Database) => void): void {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lexledger-clients-'))
  const db = new Database(path.join(dir, 'test.db'))
  try {
    run(db)
  } finally {
    db.close()
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

test('client search finds Turkish names regardless of case', () => {
  withDb((db) => {
    db.createClient({ name: 'Çağla Örnek' })
    db.createClient({ name: 'Zeki Deneme', phone: '0532 000' })
    assert.deepEqual(db.searchClients('çağla').map((c) => c.name), ['Çağla Örnek'])
    assert.deepEqual(db.searchClients('0532').map((c) => c.name), ['Zeki Deneme'])
    assert.equal(db.searchClients('yok').length, 0)
  })
})

test('client lists are in Turkish alphabetical order', () => {
  withDb((db) => {
    for (const name of ['Zeki', 'Şule', 'Çağla', 'Ahmet']) db.createClient({ name })
    const expected = ['Ahmet', 'Çağla', 'Şule', 'Zeki']
    assert.deepEqual(db.getAllClients().map((c) => c.name), expected)
    assert.deepEqual(db.searchClients('').map((c) => c.name), expected)
  })
})

test('note typed while creating a client shows up in the client notes', () => {
  withDb((db) => {
    const c = db.createClient({ name: 'Ayşe', notes: 'Akşam aranmalı' })
    assert.equal(db.getNotesByClientId(c.id).content, 'Akşam aranmalı')
  })
})

test('creation note is not lost when a separate note was already saved', () => {
  withDb((db) => {
    const c = db.createClient({ name: 'Ayşe' })
    db.saveNote(c.id, 'Sonradan yazılan')
    db.updateClient(c.id, { notes: 'İlk not' }) // state left behind by v1.1.0
    assert.equal(db.getNotesByClientId(c.id).content, 'İlk not\n\nSonradan yazılan')
  })
})

test('clearing the notes keeps them cleared', () => {
  withDb((db) => {
    const c = db.createClient({ name: 'Ayşe', notes: 'Akşam aranmalı' })
    db.saveNote(c.id, '')
    assert.equal(db.getNotesByClientId(c.id).content, '')
  })
})

test('an emptied form field clears the stored value', () => {
  withDb((db) => {
    const c = db.createClient({ name: 'Ayşe', phone: '0500' })
    assert.equal(db.updateClient(c.id, { phone: emptyToNull('  ') })?.phone, null)
    assert.equal(db.updateClient(c.id, { phone: emptyToNull(' 0501 ') })?.phone, '0501')
  })
})
