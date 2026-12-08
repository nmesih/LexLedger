import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildClientStatement } from '../src/renderer/src/utils/clientStatement'

const fee = (id: number, date: string, total: number) => ({ id, client_id: 1, description: `Ücret ${id}`, total_amount: total, collected_amount: 0, date, created_at: '' }) as any
const pay = (id: number, fee_id: number, date: string, amount: number) => ({ id, fee_id, amount, payment_date: date, payment_method: 'HAVALE', created_at: '' }) as any
const exp = (id: number, date: string, amount: number, paid_by: string, reimbursed_amount = 0) => ({ id, client_id: 1, description: `M${id}`, amount, paid_by, reimbursed: reimbursed_amount > 0, reimbursed_amount, date, created_at: '' }) as any

test('running balance, ordering and totals', () => {
  const s = buildClientStatement({
    fees: [fee(1, '2026-01-10', 10000)],
    payments: [pay(1, 1, '2026-02-01', 4000), pay(2, 1, '2026-01-10', 1000)],
    expenses: [exp(1, '2026-01-20', 500, 'OFİS', 200), exp(2, '2026-01-21', 999, 'MÜVEKKİL')]
  })
  assert.deepEqual(s.rows.map((r) => r.kind), ['FEE', 'PAYMENT', 'EXPENSE', 'REIMBURSEMENT', 'PAYMENT'])
  assert.deepEqual(s.rows.map((r) => r.balance), [10000, 9000, 9500, 9300, 5300])
  assert.equal(s.totalDebit, 10500)
  assert.equal(s.totalCredit, 5200)
  assert.equal(s.balance, 5300)
})

test('date range filters rows but keeps the true running balance', () => {
  const s = buildClientStatement({
    fees: [fee(1, '2026-01-10', 1000)],
    payments: [pay(1, 1, '2026-03-01', 300)],
    expenses: [],
    from: '2026-02-01'
  })
  assert.equal(s.rows.length, 1)
  assert.equal(s.rows[0].balance, 700)
  assert.equal(s.balance, 700)
})

test('cents do not drift', () => {
  const s = buildClientStatement({ fees: [fee(1, '2026-01-01', 0.3)], payments: [pay(1, 1, '2026-01-02', 0.1)], expenses: [] })
  assert.equal(s.balance, 0.2)
})
