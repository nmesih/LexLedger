import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Database } from '../src/main/database'
import { AuthManager } from '../src/main/auth'
import { BackupManager } from '../src/main/backup'

function setupEnv(): { dir: string; dbPath: string; db: Database; auth: AuthManager; backup: BackupManager } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lexledger-backup-test-'))
  const dbPath = path.join(dir, 'lexledger.db')
  const db = new Database(dbPath)
  const auth = new AuthManager(db, {
    isAvailable: () => true,
    encrypt: (plain: string) => Buffer.from(plain, 'utf-8').toString('base64'),
    decrypt: (enc: string) => Buffer.from(enc, 'base64').toString('utf-8')
  })
  const backup = new BackupManager(db, dir, auth, path.join(dir, 'backups'))
  return { dir, dbPath, db, auth, backup }
}

test('BackupManager refuses encrypted backup when no recovery passphrase is set', async () => {
  const { dir, db, auth, backup } = setupEnv()
  try {
    auth.updateSettings({ encryptBackups: true })
    const res = await backup.performBackup(dir)
    assert.equal(res.success, false)
    assert.ok(res.error?.includes('parola'))
  } finally {
    db.close()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('BackupManager performs encrypted backup and restores from .db.enc after data change', async () => {
  const { dir, dbPath, db, auth, backup } = setupEnv()
  const driveDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lexledger-drive-'))
  try {
    db.createClient({ name: 'Asıl Müvekkil' })
    auth.setBackupPassphrase('Kurtarma2026!')
    auth.updateSettings({ encryptBackups: true })

    const backupRes = await backup.performBackup(driveDir)
    assert.equal(backupRes.success, true)
    assert.equal(backupRes.isEncrypted, true)
    assert.equal(backupRes.googleDriveCopied, true)
    assert.ok(backupRes.path && backupRes.path.endsWith('.db.enc'))

    // Mutate DB after backup
    db.createClient({ name: 'Sonradan Eklenen' })
    assert.equal(db.getAllClients().length, 2)

    // Wrong passphrase must fail without overwriting DB
    const badRestore = await backup.restoreBackup(backupRes.path!, 'yanlis-parola')
    assert.equal(badRestore.success, false)

    // Restore using explicit recovery passphrase (simulating fresh machine)
    const okRestore = await backup.restoreBackup(backupRes.path!, 'Kurtarma2026!')
    assert.equal(okRestore.success, true)
    assert.equal(okRestore.requiresRelaunch, true)

    // Reopen restored DB and verify state rolled back to 1 client
    const reopened = new Database(dbPath)
    const clients = reopened.getAllClients()
    reopened.close()
    assert.equal(clients.length, 1)
    assert.equal(clients[0].name, 'Asıl Müvekkil')
  } finally {
    try { db.close() } catch {}
    fs.rmSync(dir, { recursive: true, force: true })
    fs.rmSync(driveDir, { recursive: true, force: true })
  }
})

test('BackupManager.restoreBackup rejects non-SQLite files', async () => {
  const { dir, db, backup } = setupEnv()
  try {
    const fakeFile = path.join(dir, 'not-a-db.db')
    fs.writeFileSync(fakeFile, 'this is plain text, not sqlite')
    const res = await backup.restoreBackup(fakeFile)
    assert.equal(res.success, false)
    assert.ok(res.error?.includes('SQLite'))
  } finally {
    try { db.close() } catch {}
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('pre-restore safety snapshot is encrypted when encrypted backups are enabled', async () => {
  const { dir, db, auth, backup } = setupEnv()
  try {
    db.createClient({ name: 'Gizli Müvekkil' })
    auth.setBackupPassphrase('Kurtarma2026!')
    auth.updateSettings({ encryptBackups: true })
    const res = await backup.performBackup()
    assert.equal(res.success, true)

    const restore = await backup.restoreBackup(res.path!, 'Kurtarma2026!')
    assert.equal(restore.success, true)

    const snapshots = fs.readdirSync(path.join(dir, 'backups')).filter((f) => f.startsWith('lexledger_pre_restore_'))
    assert.equal(snapshots.length, 1)
    assert.ok(snapshots[0].endsWith('.db.enc'), `snapshot must be encrypted: ${snapshots[0]}`)
  } finally {
    try { db.close() } catch {}
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
