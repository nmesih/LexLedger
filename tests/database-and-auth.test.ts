import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Database } from '../src/main/database'
import { AuthManager } from '../src/main/auth'

function createTempDb(): { db: Database; dir: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lexledger-test-'))
  const dbPath = path.join(dir, 'test.db')
  const db = new Database(dbPath)
  return { db, dir }
}

test('paying and deleting an installment payment syncs installment status and collected amount', () => {
  const { db, dir } = createTempDb()
  try {
    const client = db.createClient({ name: 'Test Müvekkil' })
    const { fee, installments } = db.createFeeWithInstallments(
      {
        client_id: client.id,
        description: 'Dava Vekalet Ücreti',
        total_amount: 10000,
        date: '2026-12-01'
      },
      [
        { installment_no: 1, amount: 5000, due_date: '2026-12-01' },
        { installment_no: 2, amount: 5000, due_date: '2027-01-01' }
      ]
    )

    assert.equal(installments.length, 2)

    const { installment, payment } = db.payInstallment(installments[0].id, {
      amount: 5000,
      payment_date: '2026-12-02',
      payment_method: 'HAVALE'
    })

    assert.equal(installment.status, 'ODENDI')
    assert.equal(payment.installment_id, installments[0].id)
    assert.equal(db.getFeeById(fee.id)?.collected_amount, 5000)

    // Deleting the payment must reset the installment back to BEKLIYOR
    db.deleteFeePayment(payment.id)

    const updatedInsts = db.getInstallmentsByFeeId(fee.id)
    assert.equal(updatedInsts[0].status, 'BEKLIYOR')
    assert.equal(updatedInsts[0].paid_amount, 0)
    assert.equal(db.getFeeById(fee.id)?.collected_amount, 0)
  } finally {
    db.close()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('deduplicateCalendarEvents keeps distinct deadlines on the same day and file_no', () => {
  const { db, dir } = createTempDb()
  try {
    db.createCalendarEvent({
      title: 'Bilirkişi Ücreti Deposu',
      event_type: 'SURELI_IS',
      start_date: '2026-12-20',
      file_no: '2024/245 E.'
    })
    db.createCalendarEvent({
      title: 'Cevap Dilekçesi Süresi',
      event_type: 'SURELI_IS',
      start_date: '2026-12-20',
      file_no: '2024/245 E.'
    })
    // Exact duplicate
    db.createCalendarEvent({
      title: 'Cevap Dilekçesi Süresi',
      event_type: 'SURELI_IS',
      start_date: '2026-12-20',
      file_no: '2024/245 E.'
    })

    const removed = db.deduplicateCalendarEvents()
    assert.equal(removed, 1)
    assert.equal(db.getAllCalendarEvents().length, 2)
  } finally {
    db.close()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('AuthManager supports 12-char PINs, lockout, and recovery-passphrase backup encryption', async () => {
  const { db, dir } = createTempDb()
  try {
    const auth = new AuthManager(db)
    const setRes = auth.setPin(null, 'Avukat2026!')
    assert.equal(setRes.success, true)
    assert.equal(auth.isPinSet(), true)

    auth.lock()
    assert.equal(auth.isLocked(), true)

    for (let i = 0; i < 4; i++) {
      const bad = auth.verifyPin('wrong')
      assert.equal(bad.success, false)
    }
    const fifth = auth.verifyPin('wrong')
    assert.equal(fifth.success, false)
    assert.ok((fifth.lockoutRemainingSeconds ?? 0) > 0)

    // Backup encryption with recovery passphrase
    const passRes = auth.setBackupPassphrase('GizliKurtarma2026')
    assert.equal(passRes.success, true)

    const srcFile = path.join(dir, 'plain.txt')
    const encFile = path.join(dir, 'plain.txt.enc')
    const decFile = path.join(dir, 'plain.dec.txt')
    fs.writeFileSync(srcFile, 'SQLite test payload')

    const encOk = await auth.encryptFile(srcFile, encFile)
    assert.equal(encOk, true)

    const wrongDec = await auth.decryptFileWithResult(encFile, decFile, 'wrong-pass')
    assert.equal(wrongDec.success, false)

    const rightDec = await auth.decryptFileWithResult(encFile, decFile, 'GizliKurtarma2026')
    assert.equal(rightDec.success, true)
    assert.equal(fs.readFileSync(decFile, 'utf-8'), 'SQLite test payload')
  } finally {
    db.close()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('updateCase ignores removed closed_at field and getMonthlyStats uses (year, month) order', () => {
  const { db, dir } = createTempDb()
  try {
    const client = db.createClient({ name: 'Firma A.Ş.' })
    const c = db.createCase({ client_id: client.id, type: 'DAVA', title: 'Alacak Davası' })
    const updated = db.updateCase(c.id, { status: 'SONUCLANDI', closed_at: '2026-12-07' } as any)
    assert.equal(updated?.status, 'SONUCLANDI')

    db.createOfficeExpense({
      category: 'KİRA',
      description: 'Aralık Kirası',
      amount: 12000,
      date: '2026-12-05',
      month: 12,
      year: 2026
    })
    const expenses = db.getOfficeExpensesByMonth(2026, 12)
    assert.equal(expenses.length, 1)

    const stats = db.getMonthlyStats(2026, 12)
    assert.equal(stats.totalOfficeExpenses, 12000)
  } finally {
    db.close()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
