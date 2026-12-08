/**
 * Tiered backup retention ("grandfather-father-son").
 *
 * A flat "keep the newest N" policy lets a single busy hour of edits push every
 * older backup out, leaving no clean restore point from yesterday or last week.
 * Instead we keep:
 *   - the newest `keepLatest` backups unconditionally,
 *   - the newest backup of each hour for the last `hourlyHours` hours,
 *   - the newest backup of each day for the last `dailyDays` days,
 *   - the newest backup of each month for the last `monthlyMonths` months.
 */

export interface RetentionPolicy {
  keepLatest: number
  hourlyHours: number
  dailyDays: number
  monthlyMonths: number
}

export const DEFAULT_RETENTION: RetentionPolicy = {
  keepLatest: 5,
  hourlyHours: 24,
  dailyDays: 30,
  monthlyMonths: 12
}

export interface RetentionItem {
  id: string
  time: Date
}

const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS

const pad = (n: number): string => String(n).padStart(2, '0')
const monthKey = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`
const dayKey = (d: Date): string => `${monthKey(d)}-${pad(d.getDate())}`
const hourKey = (d: Date): string => `${dayKey(d)}T${pad(d.getHours())}`

/** Returns the ids that should be deleted under the given policy. */
export function selectBackupsToDelete(
  items: RetentionItem[],
  now: Date = new Date(),
  policy: RetentionPolicy = DEFAULT_RETENTION
): string[] {
  const sorted = [...items].sort((a, b) => b.time.getTime() - a.time.getTime())
  const keep = new Set<string>()

  sorted.slice(0, policy.keepLatest).forEach((item) => keep.add(item.id))

  const monthLimit = new Date(now.getFullYear(), now.getMonth() - (policy.monthlyMonths - 1), 1)
  const buckets: Array<{ maxAgeMs: number | null; minTime?: Date; key: (d: Date) => string }> = [
    { maxAgeMs: policy.hourlyHours * HOUR_MS, key: hourKey },
    { maxAgeMs: policy.dailyDays * DAY_MS, key: dayKey },
    { maxAgeMs: null, minTime: monthLimit, key: monthKey }
  ]

  for (const bucket of buckets) {
    const seen = new Set<string>()
    for (const item of sorted) {
      const age = now.getTime() - item.time.getTime()
      if (bucket.maxAgeMs !== null && age > bucket.maxAgeMs) continue
      if (bucket.minTime && item.time < bucket.minTime) continue
      const k = bucket.key(item.time)
      if (seen.has(k)) continue
      seen.add(k)
      keep.add(item.id)
    }
  }

  return sorted.filter((item) => !keep.has(item.id)).map((item) => item.id)
}

/** Parses the local timestamp embedded in `lexledger_backup_YYYY-MM-DD_HH-MM-SS.db[.enc]`. */
export function parseBackupTimestamp(filename: string): Date | null {
  const m = filename.match(/_(\d{4})-(\d{2})-(\d{2})_(\d{2})-(\d{2})-(\d{2})\.db(?:\.enc)?$/)
  if (!m) return null
  const [, y, mo, d, h, mi, s] = m.map(Number)
  const date = new Date(y, mo - 1, d, h, mi, s)
  return isNaN(date.getTime()) ? null : date
}
