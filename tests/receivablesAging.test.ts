import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildReceivablesAging, bucketFor, daysLate } from '../src/renderer/src/utils/receivablesAging'

const inst = (id: number, client: number, due: string, amount: number, paid = 0) => ({
  id, fee_id: id, installment_no: 1, amount, paid_amount: paid, due_date: due,
  client_id: client, client_name: `M${client}`, fee_description: 'x', case_title: null
})

test('bucket boundaries', () => {
  assert.equal(bucketFor(0), 'D0_30')
  assert.equal(bucketFor(30), 'D0_30')
  assert.equal(bucketFor(31), 'D31_60')
  assert.equal(bucketFor(60), 'D31_60')
  assert.equal(bucketFor(61), 'D61_90')
  assert.equal(bucketFor(90), 'D61_90')
  assert.equal(bucketFor(91), 'D90_PLUS')
})

test('daysLate counts calendar days', () => {
  assert.equal(daysLate('2026-12-08', '2026-11-28'), 10)
  assert.equal(daysLate('2026-12-08', '2026-12-08'), 0)
})

test('aging groups remaining balances and ranks clients', () => {
  const a = buildReceivablesAging('2026-12-08', [
    inst(1, 1, '2026-12-08', 1000),
    inst(2, 1, '2026-10-01', 5000, 2000),
    inst(3, 2, '2026-06-01', 4000),
    inst(4, 3, '2026-12-20', 999),
    inst(5, 3, '2026-11-01', 500, 500)
  ])
  assert.deepEqual(a.buckets.map((b) => [b.amount, b.count]), [[1000, 1], [0, 0], [3000, 1], [4000, 1]])
  assert.equal(a.total, 8000)
  assert.equal(a.clients[0].amount, 4000)
  assert.equal(a.clients[0].clientId, 2)
  assert.equal(a.clients.length, 2)
})
