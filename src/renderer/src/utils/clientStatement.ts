/**
 * Client ledger ("cari hesap ekstresi"): fees and office-paid expenses are debits,
 * payments and expense reimbursements are credits; the balance is what the client owes.
 * Pure functions only, so the arithmetic and ordering are unit-tested.
 */
import type { Fee, FeePayment, ClientExpense } from '../types'

export type StatementKind = 'FEE' | 'EXPENSE' | 'PAYMENT' | 'REIMBURSEMENT'

export interface StatementRow {
  key: string
  date: string
  kind: StatementKind
  description: string
  debit: number
  credit: number
  balance: number
}

export interface ClientStatement {
  rows: StatementRow[]
  totalDebit: number
  totalCredit: number
  balance: number
}

const r2 = (n: number): number => Math.round(n * 100) / 100
const ORDER: Record<StatementKind, number> = { FEE: 0, EXPENSE: 1, PAYMENT: 2, REIMBURSEMENT: 3 }

export const buildClientStatement = (input: {
  fees: Fee[]
  payments: FeePayment[]
  expenses: ClientExpense[]
  from?: string
  to?: string
}): ClientStatement => {
  const feeTitle = new Map(input.fees.map((f) => [f.id, f.description]))
  const raw: Omit<StatementRow, 'balance'>[] = []

  for (const f of input.fees) {
    raw.push({
      key: `fee-${f.id}`, date: f.date, kind: 'FEE',
      description: f.case_title ? `${f.description} (${f.case_title})` : f.description,
      debit: f.total_amount, credit: 0
    })
  }
  for (const e of input.expenses) {
    // Only expenses the office advanced on the client's behalf are owed by the client.
    if (e.paid_by !== 'OFİS') continue
    raw.push({
      key: `exp-${e.id}`, date: e.date, kind: 'EXPENSE',
      description: `Masraf: ${e.description}`, debit: e.amount, credit: 0
    })
    if (e.reimbursed_amount > 0) {
      // No reimbursement date is stored; it is shown on the expense date.
      raw.push({
        key: `reimb-${e.id}`, date: e.date, kind: 'REIMBURSEMENT',
        description: `Masraf iadesi: ${e.description}`, debit: 0, credit: e.reimbursed_amount
      })
    }
  }
  for (const p of input.payments) {
    raw.push({
      key: `pay-${p.id}`, date: p.payment_date, kind: 'PAYMENT',
      description: `Tahsilat — ${feeTitle.get(p.fee_id) ?? 'Ücret'} (${p.payment_method})`,
      debit: 0, credit: p.amount
    })
  }

  raw.sort((a, b) => a.date.localeCompare(b.date) || ORDER[a.kind] - ORDER[b.kind] || a.key.localeCompare(b.key))

  let running = 0
  let totalDebit = 0
  let totalCredit = 0
  const rows: StatementRow[] = []
  for (const row of raw) {
    running = r2(running + row.debit - row.credit)
    totalDebit = r2(totalDebit + row.debit)
    totalCredit = r2(totalCredit + row.credit)
    rows.push({ ...row, balance: running })
  }

  const inRange = (d: string): boolean =>
    (!input.from || d >= input.from) && (!input.to || d <= input.to)
  const visible = rows.filter((r) => inRange(r.date))
  return {
    rows: visible,
    totalDebit: r2(visible.reduce((s, r) => s + r.debit, 0)),
    totalCredit: r2(visible.reduce((s, r) => s + r.credit, 0)),
    balance: running
  }
}
