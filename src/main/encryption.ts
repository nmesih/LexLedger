/**
 * At-rest encryption for the main SQLite database (SQLCipher-compatible, via
 * better-sqlite3-multiple-ciphers).
 *
 * Key model: a random 256-bit key is generated once and stored in a small key
 * file next to the database, wrapped by the OS keystore (Electron safeStorage:
 * macOS Keychain / Windows DPAPI). Copying `lexledger.db` alone — to another
 * machine, another OS user, or a cloud folder — therefore yields unreadable
 * data. The PIN is a separate, UI-level lock and is NOT the database key.
 *
 * Portable backups are intentionally *not* tied to this key: they are written
 * as plain SQLite (optionally wrapped by the recovery-passphrase encryption in
 * auth.ts), so they stay restorable on a fresh machine.
 */
import crypto from 'crypto'
import fs from 'fs'
import DatabaseConstructor, { Database as BetterSqlite3Database } from 'better-sqlite3-multiple-ciphers'

const SQLITE_HEADER = Buffer.from('SQLite format 3\0', 'latin1')
const KEY_PATTERN = /^[0-9a-f]{64}$/

export interface KeyProtector {
  isAvailable: () => boolean
  encrypt: (plain: string) => string
  decrypt: (encoded: string) => string
}

export class DatabaseKeyError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'DatabaseKeyError'
  }
}

/** True when the file starts with the plain SQLite magic header (i.e. NOT encrypted). */
export function isPlaintextSqlite(filePath: string): boolean {
  try {
    const fd = fs.openSync(filePath, 'r')
    try {
      const header = Buffer.alloc(16)
      const read = fs.readSync(fd, header, 0, 16, 0)
      return read === 16 && header.equals(SQLITE_HEADER)
    } finally {
      fs.closeSync(fd)
    }
  } catch {
    return false
  }
}

function fileHasContent(filePath: string): boolean {
  try {
    return fs.statSync(filePath).size > 0
  } catch {
    return false
  }
}

function assertKey(keyHex: string): void {
  if (!KEY_PATTERN.test(keyHex)) {
    throw new DatabaseKeyError('Geçersiz veritabanı anahtarı biçimi.')
  }
}

function applyKey(db: BetterSqlite3Database, keyHex: string, pragma: 'key' | 'rekey' = 'key'): void {
  assertKey(keyHex)
  db.pragma("cipher='sqlcipher'")
  db.pragma(`${pragma}="x'${keyHex}'"`)
}

/** Opens an encrypted database and proves the key is correct by reading the schema. */
export function openEncrypted(dbPath: string, keyHex: string): BetterSqlite3Database {
  const db = new DatabaseConstructor(dbPath)
  try {
    applyKey(db, keyHex)
    db.prepare('SELECT count(*) FROM sqlite_master').get()
    return db
  } catch (err) {
    try { db.close() } catch {}
    throw new DatabaseKeyError(
      'Veritabanı açılamadı: anahtar geçersiz veya dosya bozuk. Yedekten geri yüklemeniz gerekebilir.'
    )
  }
}

/** Where the database key lives. Read returns null when no key has been stored yet. */
export interface KeyStore {
  name: string
  isAvailable: () => boolean
  read: () => string | null
  write: (keyHex: string) => void
}

/** Key wrapped by Electron safeStorage (Keychain / DPAPI) and kept in a small file next to the DB. */
export function createWrappedFileKeyStore(keyFilePath: string, protector: KeyProtector): KeyStore {
  return {
    name: 'safeStorage',
    isAvailable: () => protector.isAvailable(),
    read: () => {
      if (!fs.existsSync(keyFilePath)) return null
      try {
        return protector.decrypt(fs.readFileSync(keyFilePath, 'utf-8').trim())
      } catch {
        throw new DatabaseKeyError(
          'Veritabanı anahtarı işletim sistemi anahtar zincirinden çözülemedi. Yedekten geri yüklemeniz gerekebilir.'
        )
      }
    },
    write: (keyHex) => {
      fs.writeFileSync(keyFilePath, protector.encrypt(keyHex), { mode: 0o600 })
    }
  }
}

/**
 * Finds the database key, creating one on first use.
 * Every available store is searched before a new key is generated, so switching the
 * storage backend later (e.g. after the app gets signed) never orphans an encrypted DB.
 * Returns null when no store is usable (the app then runs unencrypted rather than
 * keeping a key in plain text next to the data).
 */
export function loadOrCreateDatabaseKey(stores: KeyStore[]): string | null {
  const available = stores.filter((s) => s.isAvailable())
  if (available.length === 0) return null

  for (const store of available) {
    const existing = store.read()
    if (existing) {
      assertKey(existing)
      return existing
    }
  }

  const key = crypto.randomBytes(32).toString('hex')
  for (const store of available) {
    try {
      store.write(key)
      return key
    } catch (err) {
      console.warn(`Database key could not be stored in ${store.name}:`, err instanceof Error ? err.message : 'unknown error')
    }
  }
  // Nowhere safe to keep a key: stay unencrypted rather than lock the user out of their data.
  return null
}

function removeIfExists(filePath: string): void {
  try { fs.unlinkSync(filePath) } catch {}
}

function removeSidecars(dbPath: string): void {
  for (const suffix of ['-wal', '-shm', '-journal']) removeIfExists(`${dbPath}${suffix}`)
}

/** Best-effort overwrite before unlinking, so plaintext does not linger in the freed blocks. */
export function shredFile(filePath: string): void {
  try {
    const size = fs.statSync(filePath).size
    const fd = fs.openSync(filePath, 'r+')
    try {
      const chunk = Buffer.alloc(1024 * 1024)
      for (let written = 0; written < size; written += chunk.length) {
        fs.writeSync(fd, chunk, 0, Math.min(chunk.length, size - written), written)
      }
      fs.fsyncSync(fd)
    } finally {
      fs.closeSync(fd)
    }
  } catch {}
  removeIfExists(filePath)
}

function tableCounts(db: BetterSqlite3Database): Record<string, number> {
  const tables = db
    .prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name`)
    .all() as Array<{ name: string }>
  const counts: Record<string, number> = {}
  for (const { name } of tables) {
    counts[name] = (db.prepare(`SELECT count(*) AS c FROM "${name.replace(/"/g, '""')}"`).get() as { c: number }).c
  }
  return counts
}

const LEFTOVER_SUFFIX = '.plaintext-old'

/**
 * Encrypts an existing plaintext database in place.
 * Safe against interruption: the encrypted copy is verified (schema, row counts)
 * before it replaces the original, and the original is only shredded afterwards.
 */
export function migratePlaintextToEncrypted(dbPath: string, keyHex: string): void {
  assertKey(keyHex)
  const tmpPath = `${dbPath}.encrypting.tmp`
  const oldPath = `${dbPath}${LEFTOVER_SUFFIX}`
  removeIfExists(tmpPath)
  removeSidecars(tmpPath)

  // 1. Fold the WAL into the main file and record what we expect to find afterwards.
  const source = new DatabaseConstructor(dbPath)
  let expected: Record<string, number>
  try {
    source.pragma('wal_checkpoint(TRUNCATE)')
    source.pragma('journal_mode = DELETE')
    expected = tableCounts(source)
  } finally {
    source.close()
  }

  // 2. Encrypt a copy.
  fs.copyFileSync(dbPath, tmpPath)
  try {
    const copy = new DatabaseConstructor(tmpPath)
    try {
      copy.pragma("cipher='sqlcipher'")
      copy.pragma('journal_mode = DELETE')
      applyKey(copy, keyHex, 'rekey')
    } finally {
      copy.close()
    }

    // 3. Verify before touching the original.
    if (isPlaintextSqlite(tmpPath)) throw new Error('Şifreleme uygulanamadı.')
    const check = openEncrypted(tmpPath, keyHex)
    try {
      const integrity = check.pragma('integrity_check', { simple: true })
      if (integrity !== 'ok') throw new Error('Şifreli kopya bütünlük denetiminden geçemedi.')
      const actual = tableCounts(check)
      for (const [table, count] of Object.entries(expected)) {
        if (actual[table] !== count) {
          throw new Error(`Şifreli kopyada "${table}" tablosu eksik kayıt içeriyor.`)
        }
      }
    } finally {
      check.close()
    }
  } catch (err) {
    removeIfExists(tmpPath)
    removeSidecars(tmpPath)
    throw err
  }

  // 4. Swap, then shred the plaintext original.
  removeSidecars(dbPath)
  fs.renameSync(dbPath, oldPath)
  fs.renameSync(tmpPath, dbPath)
  shredFile(oldPath)
}

/** Shreds a plaintext original left behind by an interrupted migration. */
export function cleanupMigrationLeftovers(dbPath: string): void {
  const oldPath = `${dbPath}${LEFTOVER_SUFFIX}`
  if (fs.existsSync(oldPath)) shredFile(oldPath)
  removeIfExists(`${dbPath}.encrypting.tmp`)
}

export function dbFileState(dbPath: string): 'missing' | 'plaintext' | 'encrypted' {
  if (!fileHasContent(dbPath)) return 'missing'
  return isPlaintextSqlite(dbPath) ? 'plaintext' : 'encrypted'
}

/**
 * Writes a consistent, plain (unencrypted) SQLite snapshot of `db` to `destPath`,
 * whether or not `db` itself is encrypted, so backups remain portable.
 */
export async function writePlainCopy(
  db: BetterSqlite3Database,
  keyHex: string | null,
  destPath: string
): Promise<void> {
  if (!keyHex) {
    await db.backup(destPath)
    return
  }

  assertKey(keyHex)
  const tmpPath = `${destPath}.plain.tmp`
  removeIfExists(tmpPath)
  try {
    // VACUUM INTO keeps the source's encryption, so decrypt the copy afterwards.
    db.exec(`VACUUM INTO '${tmpPath.replace(/'/g, "''")}'`)
    const copy = new DatabaseConstructor(tmpPath)
    try {
      copy.pragma("cipher='sqlcipher'")
      copy.pragma(`key="x'${keyHex}'"`)
      copy.pragma('journal_mode = DELETE')
      copy.pragma("rekey=''")
    } finally {
      copy.close()
    }
    if (!isPlaintextSqlite(tmpPath)) throw new Error('Yedek şifresi çözülemedi.')
    fs.renameSync(tmpPath, destPath)
  } catch (err) {
    removeIfExists(tmpPath)
    removeSidecars(tmpPath)
    throw err
  }
}
