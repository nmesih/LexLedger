/**
 * Safe local date helpers to avoid UTC timezone off-by-one bugs
 * (e.g. `new Date().toISOString().split('T')[0]` shifting to yesterday in UTC+3
 * between 00:00 and 03:00, or `new Date('YYYY-MM-DD')` parsing as UTC midnight).
 */

export const pad2 = (n: number): string => String(n).padStart(2, '0')

export const toLocalYmd = (date: Date): string => {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
}

export const getTodayYmd = (): string => {
  return toLocalYmd(new Date())
}

export const parseYmdLocal = (ymd: string): Date => {
  const clean = (ymd || '').split('T')[0]
  const parts = clean.split('-').map(Number)
  if (parts.length === 3 && !parts.some(isNaN)) {
    return new Date(parts[0], parts[1] - 1, parts[2])
  }
  return new Date(ymd)
}

/**
 * Adds months while clamping the day to the last valid day of the target month
 * (e.g. Jan 31 + 1 month -> Feb 28/29 instead of overflowing into March).
 */
export const addMonthsSafe = (date: Date, months: number): Date => {
  const targetMonth = date.getMonth() + months
  const result = new Date(date.getFullYear(), targetMonth, 1)
  const daysInTargetMonth = new Date(result.getFullYear(), result.getMonth() + 1, 0).getDate()
  result.setDate(Math.min(date.getDate(), daysInTargetMonth))
  return result
}

export const formatTrDate = (
  dateStr?: string | null,
  options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }
): string => {
  if (!dateStr) return '-'
  const d = parseYmdLocal(dateStr)
  if (isNaN(d.getTime())) return dateStr
  return d.toLocaleDateString('tr-TR', options)
}

export const isYmdBeforeToday = (ymd: string): boolean => {
  if (!ymd) return false
  return ymd.split('T')[0] < getTodayYmd()
}
