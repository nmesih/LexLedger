import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Database } from '../src/main/database'
import { buildTodayAgenda, greetingFor, summarizeToday } from '../src/renderer/src/utils/todayAgenda'
import type { CalendarEvent } from '../src/renderer/src/types'

const TODAY = '2026-12-08'

function ev(partial: Partial<CalendarEvent> & { id: number }): CalendarEvent {
  return {
    title: 'Etkinlik',
    event_type: 'DURUSMA',
    start_date: TODAY,
    status: 'BEKLIYOR',
    is_ics_import: 0,
    created_at: '2026-12-01 10:00:00',
    ...partial
  } as CalendarEvent
}

const inst = (o: Partial<Parameters<typeof buildTodayAgenda>[0]['installments'][number]> & { id: number }) => ({
  fee_id: 1,
  installment_no: 1,
  amount: 5000,
  paid_amount: 0,
  due_date: '2026-12-01',
  client_id: 7,
  client_name: 'Ayşe Örnek',
  fee_description: 'Vekalet',
  case_title: 'Kira tespit',
  ...o
})

test('getOverdueInstallments returns unpaid installments due today or earlier with client context', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lexledger-today-'))
  const db = new Database(path.join(dir, 't.db'))
  try {
    const client = db.createClient({ name: 'Ayşe Örnek' })
    const { installments } = db.createFeeWithInstallments(
      { client_id: client.id, description: 'Vekalet', total_amount: 12000, date: '2026-10-01' },
      [
        { installment_no: 1, amount: 4000, due_date: '2026-11-01' }, // overdue, will be paid
        { installment_no: 2, amount: 4000, due_date: '2026-11-25' }, // overdue, partially paid
        { installment_no: 3, amount: 4000, due_date: '2026-12-08' }, // due today
        { installment_no: 4, amount: 4000, due_date: '2027-01-08' } // future
      ]
    )
    db.payInstallment(installments[0].id, { amount: 4000, payment_date: '2026-11-02', payment_method: 'HAVALE' })
    db.payInstallment(installments[1].id, { amount: 1500, payment_date: '2026-11-26', payment_method: 'HAVALE' })

    const rows = db.getOverdueInstallments(TODAY)
    assert.deepEqual(rows.map((r) => r.installment_no), [2, 3], 'paid and future installments are excluded, oldest first')
    assert.equal(rows[0].client_name, 'Ayşe Örnek')
    assert.equal(rows[0].client_id, client.id)
    assert.equal(rows[0].paid_amount, 1500)
    assert.equal(rows[0].fee_description, 'Vekalet')
    assert.throws(() => db.getOverdueInstallments('08.12.2026'))
  } finally {
    db.close()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('agenda orders overdue deadlines, then today deadlines, hearings by time, then installments', () => {
  const agenda = buildTodayAgenda({
    today: TODAY,
    events: [
      ev({ id: 1, title: 'Alacak davası', start_time: '14:00', court: 'İstanbul 7. Asliye Ticaret' }),
      ev({ id: 2, title: 'Kira tespit', start_time: '10:30', court: 'İzmir 3. Asliye Hukuk' }),
      ev({ id: 3, title: 'İtiraz süresi', event_type: 'SURELI_IS', start_date: TODAY }),
      ev({ id: 4, title: 'Cevap dilekçesi', event_type: 'SURELI_IS', start_date: '2026-12-05' }),
      ev({ id: 5, title: 'Toplantı', event_type: 'TOPLANTI', start_time: '09:00' })
    ],
    installments: [inst({ id: 10, due_date: '2026-11-26', amount: 7000 })]
  })
  assert.deepEqual(
    agenda.map((a) => a.key),
    ['event-4', 'event-3', 'event-5', 'event-2', 'event-1', 'installment-10']
  )
  assert.equal(agenda[0].tone, 'danger')
  assert.match(agenda[0].whenLabel, /3 g/)
  assert.equal(agenda[1].whenLabel, 'Bugün')
  assert.equal(agenda[3].whenLabel, '10:30')
  const last = agenda[agenda.length - 1]
  assert.equal(last.kind, 'INSTALLMENT')
  assert.equal(last.tone, 'warning')
  assert.equal(last.whenLabel, '−12 g')
  assert.equal(last.href, '/clients/7?tab=ucretler&tahsil=10')
  assert.equal(last.amount, 7000)
})

test('agenda ignores cancelled and completed events, and events on other days', () => {
  const agenda = buildTodayAgenda({
    today: TODAY,
    events: [
      ev({ id: 1, status: 'IPTAL' }),
      ev({ id: 2, status: 'TAMAMLANDI' }),
      ev({ id: 3, start_date: '2026-12-09' }), // tomorrow
      ev({ id: 4, event_type: 'SURELI_IS', start_date: '2026-12-01', status: 'TAMAMLANDI' }), // old, done
      ev({ id: 5, event_type: 'SURELI_IS', start_date: '2026-12-01', status: 'IPTAL' }),
      ev({ id: 6, event_type: 'KESIF', start_date: '2026-12-02' }) // past non-deadline: not "overdue"
    ],
    installments: []
  })
  assert.deepEqual(agenda, [])
})

test('installments use the remaining amount and day counts; due-today is neutral', () => {
  const agenda = buildTodayAgenda({
    today: TODAY,
    events: [],
    installments: [
      inst({ id: 1, due_date: TODAY, amount: 4000, paid_amount: 0 }),
      inst({ id: 2, due_date: '2026-11-28', amount: 4000, paid_amount: 1500 })
    ]
  })
  const [older, dueToday] = agenda
  assert.equal(older.key, 'installment-2')
  assert.equal(older.amount, 2500)
  assert.equal(older.whenLabel, '−10 g')
  assert.equal(dueToday.whenLabel, 'Bugün')
  assert.equal(dueToday.tone, 'neutral')
})

test('summary counts hearings, deadlines and overdue installments and phrases them in Turkish', () => {
  const agenda = buildTodayAgenda({
    today: TODAY,
    events: [
      ev({ id: 1, start_time: '10:30' }),
      ev({ id: 2, start_time: '14:00' }),
      ev({ id: 3, start_time: '16:00' }),
      ev({ id: 4, event_type: 'SURELI_IS' }),
      ev({ id: 5, event_type: 'SURELI_IS', start_date: '2026-12-04' })
    ],
    installments: [inst({ id: 1 }), inst({ id: 2 }), inst({ id: 3, due_date: TODAY })]
  })
  const s = summarizeToday(agenda)
  assert.deepEqual(s.counts, { hearings: 3, deadlines: 2, overdueInstallments: 2 })
  assert.equal(s.sentence, 'Bugün 3 duruşma ve 2 kesin süre var.')
  assert.equal(summarizeToday([]).sentence, 'Bugün için planlanmış iş yok.')
  assert.equal(
    summarizeToday(buildTodayAgenda({ today: TODAY, events: [], installments: [inst({ id: 1 })] })).sentence,
    'Bugün takvimde iş yok; 1 taksidin vadesi geçmiş.'
  )
})

test('greeting follows the hour of day', () => {
  assert.equal(greetingFor(new Date(2026, 11, 8, 8, 0)), 'Günaydın')
  assert.equal(greetingFor(new Date(2026, 11, 8, 13, 0)), 'İyi günler')
  assert.equal(greetingFor(new Date(2026, 11, 8, 21, 14)), 'İyi akşamlar')
})
