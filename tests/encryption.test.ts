import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Database } from '../src/main/database'
import { AuthManager } from '../src/main/auth'
import { BackupManager } from '../src/main/backup'
import {
  createWrappedFileKeyStore,
  DatabaseKeyError,
  isPlaintextSqlite,
  loadOrCreateDatabaseKey,
  type KeyStore
} from '../src/main/encryption'

const KEY_A = 'a'.repeat(64)
const KEY_B = 'b'.repeat(64)

function tmpDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'lexledger-enc-'))
}

const fakeProtector = {
  isAvailable: () => true,
  encrypt: (plain: string) => Buffer.from(`wrapped:${plain}`).toString('base64'),
  decrypt: (enc: string) => {
    const s = Buffer.from(enc, 'base64').toString()
    if (!s.startsWith('wrapped:')) throw new Error('bad blob')
    return s.slice('wrapped:'.length)
  }
}

test('a new database is created encrypted and cannot be read without the key', () => {
  const dir = tmpDir()
  const dbPath = path.join(dir, 'lexledger.db')
  try {
    const db = new Database(dbPath, { encryptionKey: KEY_A })
    assert.equal(db.isEncrypted, true)
    db.createClient({ name: 'Gizli Müvekkil', tc_no: '12345678901' })
    db.close()

    assert.equal(isPlaintextSqlite(dbPath), false)
    const raw = fs.readFileSync(dbPath)
    assert.equal(raw.includes(Buffer.from('Gizli Müvekkil')), false, 'client name must not appear on disk')
    assert.equal(raw.includes(Buffer.from('12345678901')), false, 'TC no must not appear on disk')

    const reopened = new Database(dbPath, { encryptionKey: KEY_A })
    assert.equal(reopened.getAllClients()[0].name, 'Gizli Müvekkil')
    reopened.close()

    assert.throws(() => new Database(dbPath, { encryptionKey: KEY_B }), DatabaseKeyError)
    assert.throws(() => new Database(dbPath), DatabaseKeyError)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('an existing plaintext database is migrated in place without losing data', () => {
  const dir = tmpDir()
  const liveDir = tmpDir()
  const dbPath = path.join(dir, 'lexledger.db')
  try {
    const plain = new Database(path.join(liveDir, 'lexledger.db'))
    const client = plain.createClient({ name: 'Eski Müvekkil' })
    plain.createFee({ client_id: client.id, description: 'Vekalet', total_amount: 1234.5, date: '2026-12-01' })
    plain.createCalendarEvent({ title: 'Duruşma', event_type: 'DURUSMA', start_date: '2026-12-21' })

    // Snapshot the files as an unclean shutdown would leave them: recent writes still in the -wal file.
    for (const suffix of ['', '-wal', '-shm']) {
      const src = path.join(liveDir, `lexledger.db${suffix}`)
      if (fs.existsSync(src)) fs.copyFileSync(src, `${dbPath}${suffix}`)
    }
    plain.close()
    assert.equal(isPlaintextSqlite(dbPath), true)
    assert.equal(fs.existsSync(`${dbPath}-wal`), true, 'test setup must leave a WAL file behind')

    const migrated = new Database(dbPath, { encryptionKey: KEY_A })
    assert.equal(isPlaintextSqlite(dbPath), false)
    assert.equal(migrated.getAllClients().length, 1)
    assert.equal(migrated.getAllFees()[0].total_amount, 1234.5)
    assert.equal(migrated.getAllCalendarEvents().length, 1)
    migrated.close()

    const leftovers = fs.readdirSync(dir).filter((f) => f.includes('plaintext-old') || f.includes('.tmp'))
    assert.deepEqual(leftovers, [])
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
    fs.rmSync(liveDir, { recursive: true, force: true })
  }
})

test('a failed migration leaves the original plaintext database untouched', () => {
  const dir = tmpDir()
  const dbPath = path.join(dir, 'lexledger.db')
  try {
    const plain = new Database(dbPath)
    plain.createClient({ name: 'Korunmalı' })
    plain.close()
    // An invalid key is rejected before anything is modified
    assert.throws(() => new Database(dbPath, { encryptionKey: 'not-a-key' }))
    assert.equal(isPlaintextSqlite(dbPath), true)
    const again = new Database(dbPath)
    assert.equal(again.getAllClients().length, 1)
    again.close()
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('exportPlainCopy writes a portable plain SQLite snapshot of an encrypted database', async () => {
  const dir = tmpDir()
  try {
    const db = new Database(path.join(dir, 'lexledger.db'), { encryptionKey: KEY_A })
    db.createClient({ name: 'Yedeklenecek' })
    const dest = path.join(dir, 'snapshot.db')
    await db.exportPlainCopy(dest)
    db.close()

    assert.equal(isPlaintextSqlite(dest), true)
    const snap = new Database(dest)
    assert.equal(snap.getAllClients()[0].name, 'Yedeklenecek')
    snap.close()
    assert.deepEqual(fs.readdirSync(dir).filter((f) => f.endsWith('.tmp')), [])
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('backup and restore round-trip with an encrypted database', async () => {
  const dir = tmpDir()
  const dbPath = path.join(dir, 'lexledger.db')
  try {
    const db = new Database(dbPath, { encryptionKey: KEY_A })
    const auth = new AuthManager(db)
    const backup = new BackupManager(db, dir, auth, path.join(dir, 'backups'))
    db.createClient({ name: 'Asıl Müvekkil' })

    const res = await backup.performBackup()
    assert.equal(res.success, true, res.error)
    assert.equal(isPlaintextSqlite(res.path!), true, 'backups stay portable (plain) unless passphrase-encrypted')

    db.createClient({ name: 'Sonradan Eklenen' })
    const restore = await backup.restoreBackup(res.path!)
    assert.equal(restore.success, true, restore.error)

    // After the app relaunches the restored (plain) file is re-encrypted automatically
    assert.equal(isPlaintextSqlite(dbPath), true)
    const reopened = new Database(dbPath, { encryptionKey: KEY_A })
    assert.equal(isPlaintextSqlite(dbPath), false)
    assert.deepEqual(reopened.getAllClients().map((c) => c.name), ['Asıl Müvekkil'])
    reopened.close()

    // The pre-restore safety snapshot is a valid plain SQLite file too
    const snapshots = fs.readdirSync(path.join(dir, 'backups')).filter((f) => f.startsWith('lexledger_pre_restore_'))
    assert.equal(snapshots.length, 1)
    assert.equal(isPlaintextSqlite(path.join(dir, 'backups', snapshots[0])), true)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

function memoryStore(name: string, available = true, initial: string | null = null): KeyStore & { value: string | null } {
  const store = {
    name,
    value: initial,
    isAvailable: () => available,
    read: () => store.value,
    write: (k: string) => { store.value = k }
  }
  return store
}

test('database key is generated once, persisted wrapped, and reloaded', () => {
  const dir = tmpDir()
  const keyFile = path.join(dir, 'lexledger.key')
  try {
    const store = createWrappedFileKeyStore(keyFile, fakeProtector)
    const first = loadOrCreateDatabaseKey([store])
    assert.match(first!, /^[0-9a-f]{64}$/)
    assert.equal(fs.readFileSync(keyFile, 'utf-8').includes(first!), false, 'key must not be stored in plain text')
    assert.equal(loadOrCreateDatabaseKey([store]), first)

    fs.writeFileSync(keyFile, 'garbage')
    assert.throws(() => loadOrCreateDatabaseKey([store]), DatabaseKeyError)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('without any usable key store no key is created (app falls back to unencrypted)', () => {
  assert.equal(loadOrCreateDatabaseKey([memoryStore('a', false), memoryStore('b', false)]), null)
  assert.equal(loadOrCreateDatabaseKey([]), null)
})

test('an existing key in a later store is reused instead of generating a new one', () => {
  // e.g. the key was created via the Keychain tool; safeStorage becomes available after the app gets signed
  const existing = 'c'.repeat(64)
  const preferred = memoryStore('safeStorage', true, null)
  const fallback = memoryStore('keychain', true, existing)
  assert.equal(loadOrCreateDatabaseKey([preferred, fallback]), existing)
  assert.equal(preferred.value, null, 'must not create a second, conflicting key')

  // No key anywhere: created in the first available store only
  const a = memoryStore('a', false)
  const b = memoryStore('b', true)
  const c = memoryStore('c', true)
  const created = loadOrCreateDatabaseKey([a, b, c])
  assert.match(created!, /^[0-9a-f]{64}$/)
  assert.equal(a.value, null)
  assert.equal(b.value, created)
  assert.equal(c.value, null)
})

test('a store that fails to write is skipped, and the key never leaks into logs', () => {
  const failing: KeyStore = {
    name: 'failing',
    isAvailable: () => true,
    read: () => null,
    write: () => { throw new Error('keychain locked') }
  }
  const warns: string[] = []
  const origWarn = console.warn
  console.warn = (...a: unknown[]) => { warns.push(a.join(' ')) }
  try {
    const fallback = memoryStore('fallback')
    const key = loadOrCreateDatabaseKey([failing, fallback])
    assert.equal(fallback.value, key, 'falls through to the next store')
    assert.equal(warns.some((w) => w.includes(key!)), false, 'key must not be logged')

    // Every store failing -> unencrypted fallback, not a crash
    assert.equal(loadOrCreateDatabaseKey([failing]), null)
  } finally {
    console.warn = origWarn
  }
})
