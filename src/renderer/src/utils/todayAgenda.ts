/**
 * Builds the "Bugün" (today) agenda: what needs the lawyer's attention right now.
 * Pure functions only, so the ordering and wording rules are unit-tested.
 */
import type { CalendarEvent } from '../types'
import { parseYmdLocal } from './date'

export interface OverdueInstallment {
  id: number
  fee_id: number
  installment_no: number
  amount: number
  paid_amount: number
  due_date: string
  client_id: number
  client_name: string
  fee_description: string
  case_title?: string | null
}

export type AgendaKind = 'DEADLINE' | 'HEARING' | 'EVENT' | 'INSTALLMENT'
export type AgendaTone = 'danger' | 'info' | 'warning' | 'neutral'

export interface AgendaItem {
  key: string
  kind: AgendaKind
  tone: AgendaTone
  /** "Bugün", "10:30", "−12 g" */
  whenLabel: string
  title: string
  subtitle?: string
  tag: string
  amount?: number
  /** In-app route to act on the item (installments open their payment dialog). */
  href?: string
  /** Calendar event id, when the item can be marked done. */
  eventId?: number
}

export interface TodaySummary {
  counts: { hearings: number; deadlines: number; overdueInstallments: number }
  sentence: string
}

const DAY_MS = 24 * 60 * 60 * 1000

function daysBetween(fromYmd: string, toYmd: string): number {
  return Math.round((parseYmdLocal(toYmd).getTime() - parseYmdLocal(fromYmd).getTime()) / DAY_MS)
}

const round2 = (n: number): number => Math.round(n * 100) / 100

const TAGS: Record<CalendarEvent['event_type'], string> = {
  DURUSMA: 'Duruşma',
  SURELI_IS: 'Kesin süre',
  KESIF: 'Keşif',
  TOPLANTI: 'Toplantı',
  DIGER: 'Diğer'
}

function eventSubtitle(e: CalendarEvent): string | undefined {
  const parts = [e.court || e.location, e.file_no, e.client_name].filter(Boolean) as string[]
  return parts.length > 0 ? parts.join(' · ') : undefined
}

interface Ranked {
  group: number
  order: string
  item: AgendaItem
}

export function buildTodayAgenda(input: {
  today: string
  events: CalendarEvent[]
  installments: OverdueInstallment[]
}): AgendaItem[] {
  const { today } = input
  const ranked: Ranked[] = []

  for (const e of input.events) {
    if (e.status !== 'BEKLIYOR') continue
    const date = (e.start_date || '').split('T')[0]
    const isDeadline = e.event_type === 'SURELI_IS'

    if (isDeadline && date < today) {
      ranked.push({
        group: 0,
        order: date,
        item: {
          key: `event-${e.id}`,
          kind: 'DEADLINE',
          tone: 'danger',
          whenLabel: `−${daysBetween(date, today)} g`,
          title: e.title,
          subtitle: eventSubtitle(e),
          tag: 'Süresi geçti',
          eventId: e.id
        }
      })
      continue
    }

    if (date !== today) continue

    if (isDeadline) {
      ranked.push({
        group: 1,
        order: e.start_time || '',
        item: {
          key: `event-${e.id}`,
          kind: 'DEADLINE',
          tone: 'danger',
          whenLabel: 'Bugün',
          title: e.title,
          subtitle: eventSubtitle(e),
          tag: TAGS.SURELI_IS,
          eventId: e.id
        }
      })
      continue
    }

    const timed = Boolean(e.start_time)
    ranked.push({
      group: 2,
      // untimed events sort after timed ones
      order: timed ? e.start_time! : '99:99',
      item: {
        key: `event-${e.id}`,
        kind: e.event_type === 'DURUSMA' ? 'HEARING' : 'EVENT',
        tone: e.event_type === 'DURUSMA' || e.event_type === 'KESIF' ? 'info' : 'neutral',
        whenLabel: timed ? e.start_time! : 'Tüm gün',
        title: e.title,
        subtitle: eventSubtitle(e),
        tag: TAGS[e.event_type] ?? TAGS.DIGER,
        eventId: e.id
      }
    })
  }

  for (const i of input.installments) {
    const due = (i.due_date || '').split('T')[0]
    if (due > today) continue
    const overdue = due < today
    ranked.push({
      group: 3,
      order: due,
      item: {
        key: `installment-${i.id}`,
        kind: 'INSTALLMENT',
        tone: overdue ? 'warning' : 'neutral',
        whenLabel: overdue ? `−${daysBetween(due, today)} g` : 'Bugün',
        title: `${i.client_name} — ${i.installment_no}. taksit`,
        subtitle: i.case_title || i.fee_description,
        tag: 'Tahsilat',
        amount: round2(i.amount - (i.paid_amount || 0)),
        href: `/clients/${i.client_id}?tab=ucretler&tahsil=${i.id}`
      }
    })
  }

  return ranked
    .sort((a, b) => a.group - b.group || a.order.localeCompare(b.order))
    .map((r) => r.item)
}

export function summarizeToday(agenda: AgendaItem[]): TodaySummary {
  const hearings = agenda.filter((a) => a.kind === 'HEARING').length
  const deadlines = agenda.filter((a) => a.kind === 'DEADLINE').length
  const others = agenda.filter((a) => a.kind === 'EVENT').length
  const installments = agenda.filter((a) => a.kind === 'INSTALLMENT')
  const overdueInstallments = installments.filter((a) => a.tone === 'warning').length
  const dueToday = installments.length - overdueInstallments

  const parts: string[] = []
  if (hearings > 0) parts.push(`${hearings} duruşma`)
  if (deadlines > 0) parts.push(`${deadlines} kesin süre`)

  let sentence: string
  if (parts.length > 0) {
    sentence = `Bugün ${parts.join(' ve ')} var.`
  } else if (others > 0) {
    sentence = `Bugün ${others} etkinlik var.`
  } else if (overdueInstallments > 0) {
    sentence = `Bugün takvimde iş yok; ${overdueInstallments} taksidin vadesi geçmiş.`
  } else if (dueToday > 0) {
    sentence = `Bugün takvimde iş yok; ${dueToday} taksidin vadesi bugün.`
  } else {
    sentence = 'Bugün için planlanmış iş yok.'
  }

  return { counts: { hearings, deadlines, overdueInstallments }, sentence }
}

export function greetingFor(now: Date = new Date()): string {
  const h = now.getHours()
  if (h < 12) return 'Günaydın'
  if (h < 18) return 'İyi günler'
  return 'İyi akşamlar'
}
