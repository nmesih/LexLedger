import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  ArrowRight,
  CalendarClock,
  Check,
  Coffee,
  Eye,
  EyeOff,
  Gavel,
  Hourglass,
  Receipt,
  RefreshCw
} from 'lucide-react'
import Header from '../components/layout/Header'
import type { CalendarEvent, MonthlyStats } from '../types'
import { parseYmdLocal, toLocalYmd } from '../utils/date'
import { usePrivacyMode } from '../utils/usePrivacyMode'
import {
  buildTodayAgenda,
  greetingFor,
  summarizeToday,
  type AgendaItem,
  type AgendaTone,
  type OverdueInstallment
} from '../utils/todayAgenda'

const LOOKBACK_DAYS = 60
const LOOKAHEAD_DAYS = 7

const TONE_STYLES: Record<AgendaTone, { dot: string; when: string; tag: string }> = {
  danger: {
    dot: 'bg-rose-500',
    when: 'text-rose-600 font-semibold',
    tag: 'bg-rose-50 text-rose-700 border-rose-200'
  },
  info: {
    dot: 'bg-blue-500',
    when: 'text-slate-500 font-medium',
    tag: 'bg-blue-50 text-blue-700 border-blue-200'
  },
  warning: {
    dot: 'bg-amber-500',
    when: 'text-amber-600 font-semibold',
    tag: 'bg-amber-50 text-amber-700 border-amber-200'
  },
  neutral: {
    dot: 'bg-slate-400',
    when: 'text-slate-500 font-medium',
    tag: 'bg-slate-50 text-slate-600 border-slate-200'
  }
}

const formatCurrency = (val: number): string =>
  val.toLocaleString('tr-TR', { style: 'currency', currency: 'TRY' })

const addDays = (ymd: string, days: number): string => {
  const d = parseYmdLocal(ymd)
  d.setDate(d.getDate() + days)
  return toLocalYmd(d)
}

export const Today: React.FC = () => {
  const navigate = useNavigate()
  const [today, setToday] = useState<string>(() => toLocalYmd(new Date()))
  const [events, setEvents] = useState<CalendarEvent[]>([])
  const [installments, setInstallments] = useState<OverdueInstallment[]>([])
  const [stats, setStats] = useState<MonthlyStats | null>(null)
  const [receivables, setReceivables] = useState<number>(0)
  const { isMasked, toggleMask } = usePrivacyMode()
  const [loading, setLoading] = useState<boolean>(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    const now = toLocalYmd(new Date())
    setToday(now)
    try {
      setError(null)
      const [y, m] = now.split('-').map(Number)
      const [eventList, overdue, monthly, receivableRes] = await Promise.all([
        window.api.calendar.getByRange(addDays(now, -LOOKBACK_DAYS), addDays(now, LOOKAHEAD_DAYS)),
        window.api.feeInstallments.getOverdue(now),
        window.api.dashboard.getMonthlyStats(y, m),
        window.api.dashboard.getTotalReceivables()
      ])
      setEvents(eventList || [])
      setInstallments(overdue || [])
      setStats(monthly)
      setReceivables(
        typeof receivableRes === 'number' ? receivableRes : (receivableRes?.totalReceivable ?? 0)
      )
    } catch (err: any) {
      console.error('Today load error:', err)
      setError(err?.message || 'Bugünün verileri yüklenirken bir hata oluştu.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
    const interval = setInterval(load, 60_000) // also rolls the date over at midnight
    const handler = (): void => {
      load()
    }
    window.addEventListener('focus', handler)
    window.addEventListener('calendar-events-updated', handler)
    return () => {
      clearInterval(interval)
      window.removeEventListener('focus', handler)
      window.removeEventListener('calendar-events-updated', handler)
    }
  }, [load])

  const agenda = useMemo(() => buildTodayAgenda({ today, events, installments }), [today, events, installments])
  const summary = useMemo(() => summarizeToday(agenda), [agenda])

  const upcoming = useMemo(
    () =>
      events
        .filter((e) => e.status === 'BEKLIYOR' && e.start_date > today)
        .sort((a, b) => (a.start_date + (a.start_time || '99')).localeCompare(b.start_date + (b.start_time || '99')))
        .slice(0, 8),
    [events, today]
  )

  const handleComplete = async (eventId: number): Promise<void> => {
    try {
      await window.api.calendar.update(eventId, { status: 'TAMAMLANDI' })
      window.dispatchEvent(new CustomEvent('calendar-events-updated'))
      await load()
    } catch (err: any) {
      setError(err?.message || 'Kayıt güncellenemedi.')
    }
  }

  const money = (val: number): string => (isMasked ? '₺•••••' : formatCurrency(val))

  const longDate = parseYmdLocal(today).toLocaleDateString('tr-TR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  })

  const tiles: Array<{ label: string; value: number; icon: React.ReactNode; cls: string }> = [
    {
      label: 'Duruşma',
      value: summary.counts.hearings,
      icon: <Gavel className="w-4 h-4" />,
      cls: 'bg-blue-50 text-blue-700 border-blue-100'
    },
    {
      label: 'Kesin süre',
      value: summary.counts.deadlines,
      icon: <Hourglass className="w-4 h-4" />,
      cls: 'bg-rose-50 text-rose-700 border-rose-100'
    },
    {
      label: 'Vadesi geçen taksit',
      value: summary.counts.overdueInstallments,
      icon: <Receipt className="w-4 h-4" />,
      cls: 'bg-amber-50 text-amber-700 border-amber-100'
    }
  ]

  return (
    <div className="space-y-6">
      <Header
        title="Bugün"
        subtitle={longDate}
        actionButton={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleMask}
              title={isMasked ? 'Miktarları Göster' : 'Miktarları Gizle'}
              className="inline-flex items-center gap-2 px-3 py-2 text-sm font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              {isMasked ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              <span>{isMasked ? 'Miktarları Göster' : 'Miktarları Gizle'}</span>
            </button>
            <button
              type="button"
              onClick={() => load()}
              title="Yenile"
              className="p-2 text-slate-500 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        }
      />

      {error && (
        <div className="px-4 py-3 text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-lg">{error}</div>
      )}

      <div>
        <h3 className="text-2xl font-bold text-slate-900 tracking-tight">{greetingFor()}</h3>
        <p className="text-sm text-slate-500 mt-0.5">{loading ? 'Bugünün işleri yükleniyor…' : summary.sentence}</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {tiles.map((t) => (
          <div key={t.label} className={`rounded-xl border px-4 py-3 ${t.cls}`}>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide">
              {t.icon}
              <span>{t.label}</span>
            </div>
            <div className="text-3xl font-bold mt-1 tabular-nums">{t.value}</div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <section className="xl:col-span-2 bg-white rounded-xl border border-slate-200/90 shadow-sm">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <h4 className="text-sm font-bold text-slate-800">Günün akışı</h4>
            <span className="text-xs text-slate-400">{agenda.length} kayıt</span>
          </div>

          {!loading && agenda.length === 0 ? (
            <div className="px-5 py-12 flex flex-col items-center text-center text-slate-500">
              <Coffee className="w-8 h-8 text-[#C9A84C] mb-3" />
              <p className="font-semibold text-slate-700">Bugün bekleyen iş yok</p>
              <p className="text-sm mt-1">Duruşma, süre ve vadesi gelen taksit görünmüyor.</p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {agenda.map((item) => (
                <AgendaRow
                  key={item.key}
                  item={item}
                  money={money}
                  onOpen={() => navigate(item.href ?? '/calendar')}
                  onComplete={item.eventId ? () => handleComplete(item.eventId!) : undefined}
                />
              ))}
            </ul>
          )}
        </section>

        <section className="bg-white rounded-xl border border-slate-200/90 shadow-sm self-start">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <h4 className="text-sm font-bold text-slate-800">Önümüzdeki {LOOKAHEAD_DAYS} gün</h4>
            <Link to="/calendar" className="text-xs font-medium text-[#9a7524] hover:underline inline-flex items-center gap-1">
              Takvimi aç <ArrowRight className="w-3 h-3" />
            </Link>
          </div>
          {upcoming.length === 0 ? (
            <p className="px-5 py-8 text-sm text-slate-400 text-center">Önümüzdeki günlerde kayıt yok.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {upcoming.map((e) => {
                const d = parseYmdLocal(e.start_date)
                return (
                  <li key={e.id} className="px-5 py-3 flex items-center gap-3">
                    <div className="w-11 flex-shrink-0 text-center bg-slate-50 border border-slate-200 rounded-lg py-1">
                      <div className="text-[10px] uppercase text-slate-400 leading-none">
                        {d.toLocaleDateString('tr-TR', { month: 'short' })}
                      </div>
                      <div className="text-base font-bold text-slate-800 leading-tight">{d.getDate()}</div>
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-800 truncate">{e.title}</p>
                      <p className="text-xs text-slate-500 truncate">
                        {[d.toLocaleDateString('tr-TR', { weekday: 'long' }), e.start_time, e.court]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      </div>

      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 px-1 text-sm text-slate-500">
        <CalendarClock className="w-4 h-4 text-[#C9A84C]" />
        <span>
          Bu ay tahsilat <b className="text-slate-800">{money(stats?.totalCollected ?? 0)}</b>
        </span>
        <span>
          Gider <b className="text-slate-800">{money(stats?.totalOfficeExpenses ?? 0)}</b>
        </span>
        <span>
          Toplam alacak <b className="text-slate-800">{money(receivables)}</b>
        </span>
        <Link to="/dashboard" className="ml-auto font-medium text-[#9a7524] hover:underline inline-flex items-center gap-1">
          Mali detaya git <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>
    </div>
  )
}

const AgendaRow: React.FC<{
  item: AgendaItem
  money: (v: number) => string
  onOpen: () => void
  onComplete?: () => void
}> = ({ item, money, onOpen, onComplete }) => {
  const tone = TONE_STYLES[item.tone]
  return (
    <li className="px-5 py-3.5 flex items-center gap-4 hover:bg-slate-50/70">
      <span className={`w-16 flex-shrink-0 text-sm tabular-nums ${tone.when}`}>{item.whenLabel}</span>
      <span className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${tone.dot}`} />
      <button type="button" onClick={onOpen} className="min-w-0 flex-1 text-left cursor-pointer">
        <p className="text-sm font-semibold text-slate-800 truncate">{item.title}</p>
        {item.subtitle && <p className="text-xs text-slate-500 truncate">{item.subtitle}</p>}
      </button>
      {item.amount !== undefined && (
        <span className="text-sm font-semibold text-slate-800 tabular-nums">{money(item.amount)}</span>
      )}
      <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-md border flex-shrink-0 ${tone.tag}`}>
        {item.tag}
      </span>
      {onComplete ? (
        <button
          type="button"
          onClick={onComplete}
          title="Tamamlandı olarak işaretle"
          className="p-1.5 text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-md cursor-pointer"
        >
          <Check className="w-4 h-4" />
        </button>
      ) : (
        <button
          type="button"
          onClick={onOpen}
          className="px-2.5 py-1 text-xs font-semibold text-[#0F1B2D] bg-[#C9A84C]/90 hover:bg-[#C9A84C] rounded-md cursor-pointer flex-shrink-0"
        >
          Tahsil et
        </button>
      )}
    </li>
  )
}

export default Today
