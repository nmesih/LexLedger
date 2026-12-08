import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Database } from '../src/main/database'
import { AuthManager } from '../src/main/auth'
import { canRendererReadSetting, canRendererWriteSetting, filterRendererSettings } from '../src/main/settingsPolicy'

test('renderer cannot read or write protected security settings', () => {
  for (const key of ['app_pin_enabled', 'app_pin_hash', 'app_pin_salt', 'app_backup_passphrase_enc', 'app_encrypt_backups', 'anything_else']) {
    assert.equal(canRendererWriteSetting(key), false, `write ${key}`)
    assert.equal(canRendererReadSetting(key), false, `read ${key}`)
  }
  assert.equal(canRendererWriteSetting('office_name'), true)
  assert.equal(canRendererWriteSetting('google_drive_path'), true)
  assert.deepEqual(
    filterRendererSettings({ office_name: 'Büro', app_pin_hash: 'abc', google_drive_path: '/x' }),
    { office_name: 'Büro', google_drive_path: '/x' }
  )
})

test('PIN lockout survives an app restart and escalates', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lexledger-sec-'))
  const dbPath = path.join(dir, 'test.db')
  try {
    let db = new Database(dbPath)
    let auth = new AuthManager(db)
    auth.setPin(null, '4821')
    auth.lock()
    for (let i = 0; i < 5; i++) auth.verifyPin('0000')
    db.close()

    // Restart: a fresh AuthManager must still be locked out
    db = new Database(dbPath)
    auth = new AuthManager(db)
    const afterRestart = auth.verifyPin('4821')
    assert.equal(afterRestart.success, false)
    assert.ok((afterRestart.lockoutRemainingSeconds ?? 0) > 0)

    // Simulate the first lockout expiring; the next wrong PIN locks for longer
    db.setSetting('app_pin_lockout_until', String(Date.now() - 1000))
    const sixth = auth.verifyPin('0000')
    assert.ok((sixth.lockoutRemainingSeconds ?? 0) > 30, `escalated: ${sixth.lockoutRemainingSeconds}`)

    db.setSetting('app_pin_lockout_until', String(Date.now() - 1000))
    assert.equal(auth.verifyPin('4821').success, true)
    assert.equal(db.getSetting('app_pin_failed_attempts'), '0')
    db.close()
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
