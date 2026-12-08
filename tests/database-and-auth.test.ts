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

test('deduplicateCalendarEvents never merges different hearings that only share date, time and title', () => {
  const { db, dir } = createTempDb()
  try {
    db.createCalendarEvent({ title: 'Duruşma', event_type: 'DURUSMA', start_date: '2026-12-21', start_time: '09:30', court: 'İstanbul 4. Asliye Ticaret' })
    db.createCalendarEvent({ title: 'Duruşma', event_type: 'DURUSMA', start_date: '2026-12-21', start_time: '09:30', court: 'Kadıköy 2. Aile' })
    // Same court and time but different files: two distinct hearings
    db.createCalendarEvent({ title: 'Duruşma', event_type: 'DURUSMA', start_date: '2026-12-22', start_time: '10:00', court: 'Bakırköy 1. İş', file_no: '2024/1 E.' })
    db.createCalendarEvent({ title: 'Duruşma', event_type: 'DURUSMA', start_date: '2026-12-22', start_time: '10:00', court: 'Bakırköy 1. İş', file_no: '2024/2 E.' })

    assert.equal(db.deduplicateCalendarEvents(), 0)
    assert.equal(db.getAllCalendarEvents().length, 4)
  } finally {
    db.close()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('deduplicateCalendarEvents still merges the same hearing imported from two sources', () => {
  const { db, dir } = createTempDb()
  try {
    // UYAP export (has file_no) and Apple Calendar copy (no file_no) of one hearing
    db.createCalendarEvent({ title: '2024/9 E. Duruşma', event_type: 'DURUSMA', start_date: '2026-12-23', start_time: '11:00', court: 'Ankara 3. Asliye Hukuk', file_no: '2024/9 E.', ics_uid: 'x@avukat-portal' })
    db.createCalendarEvent({ title: 'Duruşma - Ankara', event_type: 'DURUSMA', start_date: '2026-12-23', start_time: '11:00', court: 'Ankara 3. Asliye Hukuk', ics_uid: 'apple-uuid' })
    assert.equal(db.deduplicateCalendarEvents(), 1)
  } finally {
    db.close()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('opening the database does not silently delete calendar events', () => {
  const { db, dir } = createTempDb()
  const dbPath = path.join(dir, 'test.db')
  try {
    db.createCalendarEvent({ title: 'Cevap Süresi', event_type: 'SURELI_IS', start_date: '2026-12-20', file_no: '2024/245 E.' })
    db.createCalendarEvent({ title: 'Cevap Süresi', event_type: 'SURELI_IS', start_date: '2026-12-20', file_no: '2024/245 E.' })
    db.close()
    const reopened = new Database(dbPath)
    assert.equal(reopened.getAllCalendarEvents().length, 2)
    reopened.close()
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

function setupInstallmentFee(db: Database) {
  const client = db.createClient({ name: 'Taksit Müvekkil' })
  return db.createFeeWithInstallments(
    { client_id: client.id, description: 'Vekalet', total_amount: 10000, date: '2026-12-01' },
    [
      { installment_no: 1, amount: 5000, due_date: '2026-12-01' },
      { installment_no: 2, amount: 5000, due_date: '2027-01-01' }
    ]
  )
}

test('an installment cannot be collected twice', () => {
  const { db, dir } = createTempDb()
  try {
    const { fee, installments } = setupInstallmentFee(db)
    db.payInstallment(installments[0].id, { amount: 5000, payment_date: '2026-12-02', payment_method: 'HAVALE' })
    assert.throws(() =>
      db.payInstallment(installments[0].id, { amount: 5000, payment_date: '2026-12-03', payment_method: 'HAVALE' })
    )
    assert.equal(db.getFeeById(fee.id)?.collected_amount, 5000)
  } finally {
    db.close()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('partial installment payments accumulate and deleting one recomputes the rest', () => {
  const { db, dir } = createTempDb()
  try {
    const { fee, installments } = setupInstallmentFee(db)
    const first = db.payInstallment(installments[0].id, { amount: 2000, payment_date: '2026-12-02', payment_method: 'NAKIT' })
    assert.equal(first.installment.status, 'BEKLIYOR')
    assert.equal(first.installment.paid_amount, 2000)

    // Overpaying the remaining 3000 is rejected
    assert.throws(() =>
      db.payInstallment(installments[0].id, { amount: 3500, payment_date: '2026-12-03', payment_method: 'NAKIT' })
    )

    const second = db.payInstallment(installments[0].id, { amount: 3000, payment_date: '2026-12-04', payment_method: 'NAKIT' })
    assert.equal(second.installment.status, 'ODENDI')
    assert.equal(second.installment.paid_amount, 5000)

    db.deleteFeePayment(second.payment.id)
    const inst = db.getInstallmentsByFeeId(fee.id)[0]
    assert.equal(inst.status, 'BEKLIYOR')
    assert.equal(inst.paid_amount, 2000)
    assert.equal(inst.payment_date, '2026-12-02')
    assert.equal(db.getFeeById(fee.id)?.collected_amount, 2000)
  } finally {
    db.close()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('zero, negative and non-numeric amounts are rejected', () => {
  const { db, dir } = createTempDb()
  try {
    const { fee, installments } = setupInstallmentFee(db)
    assert.throws(() => db.payInstallment(installments[1].id, { amount: 0, payment_date: '2026-12-02', payment_method: 'HAVALE' }))
    assert.throws(() => db.createFeePayment({ fee_id: fee.id, amount: -50, payment_date: '2026-12-02', payment_method: 'HAVALE' }))
    assert.throws(() => db.createFeePayment({ fee_id: fee.id, amount: Number('abc'), payment_date: '2026-12-02', payment_method: 'HAVALE' }))
    assert.throws(() => db.createFee({ client_id: fee.client_id, description: 'x', total_amount: -1, date: '2026-12-01' }))
    assert.throws(() => db.createOfficeExpense({ category: 'KIRA', description: 'x', amount: -10, date: '2026-12-01' } as any))
    // Amounts are stored rounded to kuruş
    const p = db.createFeePayment({ fee_id: fee.id, amount: 0.1 + 0.2, payment_date: '2026-12-02', payment_method: 'HAVALE' })
    assert.equal(p.amount, 0.3)
  } finally {
    db.close()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('a payment entered without an installment reduces the oldest open installments', () => {
  const { db, dir } = createTempDb()
  try {
    const client = db.createClient({ name: 'Toplu Tahsilat' })
    const { fee } = db.createFeeWithInstallments(
      { client_id: client.id, description: 'Ücret', total_amount: 15000, date: '2026-01-01' },
      [
        { installment_no: 1, amount: 5000, due_date: '2026-02-01' },
        { installment_no: 2, amount: 5000, due_date: '2026-03-01' },
        { installment_no: 3, amount: 5000, due_date: '2026-04-01' }
      ]
    )
    const p1 = db.createFeePayment({ fee_id: fee.id, amount: 7000, payment_date: '2026-02-05', payment_method: 'NAKİT' } as any)
    let rows = db.getInstallmentsByFeeId(fee.id)
    assert.deepEqual(rows.map((r) => [r.status, r.paid_amount]), [['ODENDI', 5000], ['BEKLIYOR', 2000], ['BEKLIYOR', 0]])

    db.createFeePayment({ fee_id: fee.id, amount: 8000, payment_date: '2026-03-05', payment_method: 'NAKİT' } as any)
    rows = db.getInstallmentsByFeeId(fee.id)
    assert.ok(rows.every((r) => r.status === 'ODENDI'))

    db.deleteFeePayment(p1.id)
    rows = db.getInstallmentsByFeeId(fee.id)
    assert.deepEqual(rows.map((r) => [r.status, r.paid_amount]), [['ODENDI', 5000], ['BEKLIYOR', 3000], ['BEKLIYOR', 0]])
  } finally {
    db.close()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
