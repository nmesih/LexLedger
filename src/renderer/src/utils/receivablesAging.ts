/**
 * Receivables aging: groups overdue installment balances by how late they are.
 * Pure functions only, so bucket boundaries are unit-tested.
 */
import type { OverdueInstallment } from './todayAgenda'
import { parseYmdLocal } from './date'

export type AgingBucketKey = 'D0_30' | 'D31_60' | 'D61_90' | 'D90_PLUS'

export interface AgingBucket {
  key: AgingBucketKey
  label: string
  amount: number
  count: number
}

export interface AgingClient {
  clientId: number
  clientName: string
  amount: number
  oldestDays: number
}

export interface ReceivablesAging {
  buckets: AgingBucket[]
  total: number
  clients: AgingClient[]
}

const LABELS: Record<AgingBucketKey, string> = {
  D0_30: '0–30 gün',
  D31_60: '31–60 gün',
  D61_90: '61–90 gün',
  D90_PLUS: '90+ gün'
}

export const bucketFor = (daysLate: number): AgingBucketKey =>
  daysLate <= 30 ? 'D0_30' : daysLate <= 60 ? 'D31_60' : daysLate <= 90 ? 'D61_90' : 'D90_PLUS'

export const daysLate = (today: string, due: string): number =>
  Math.round((parseYmdLocal(today).getTime() - parseYmdLocal(due).getTime()) / 86_400_000)

const remaining = (i: OverdueInstallment): number =>
  Math.max(0, Math.round((i.amount - i.paid_amount) * 100) / 100)

export const buildReceivablesAging = (
  today: string,
  installments: OverdueInstallment[]
): ReceivablesAging => {
  const buckets: AgingBucket[] = (Object.keys(LABELS) as AgingBucketKey[]).map((key) => ({
    key,
    label: LABELS[key],
    amount: 0,
    count: 0
  }))
  const byClient = new Map<number, AgingClient>()
  let total = 0

  for (const inst of installments) {
    const left = remaining(inst)
    const late = daysLate(today, inst.due_date)
    if (left <= 0 || late < 0) continue
    const bucket = buckets.find((b) => b.key === bucketFor(late))!
    bucket.amount = Math.round((bucket.amount + left) * 100) / 100
    bucket.count += 1
    total = Math.round((total + left) * 100) / 100

    const c = byClient.get(inst.client_id) ?? {
      clientId: inst.client_id,
      clientName: inst.client_name,
      amount: 0,
      oldestDays: 0
    }
    c.amount = Math.round((c.amount + left) * 100) / 100
    c.oldestDays = Math.max(c.oldestDays, late)
    byClient.set(inst.client_id, c)
  }

  const clients = [...byClient.values()].sort(
    (a, b) => b.amount - a.amount || b.oldestDays - a.oldestDays
  )
  return { buckets, total, clients }
}
