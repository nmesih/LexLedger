import test from 'node:test'
import assert from 'node:assert/strict'
import {
  adjustForAdliTatil,
  adjustForHmkWeekend,
  parseCourtMinute,
  parseTrDateToYmd
} from '../src/renderer/src/utils/minuteParser'

test('parseTrDateToYmd validates real calendar dates and rejects rollovers', () => {
  assert.equal(parseTrDateToYmd('15/10/2026'), '2026-10-15')
  assert.equal(parseTrDateToYmd('5.3.2026'), '2026-03-05')
  assert.equal(parseTrDateToYmd('31/02/2026'), null)
  assert.equal(parseTrDateToYmd('29/02/2024'), '2024-02-29')
  assert.equal(parseTrDateToYmd('29/02/2025'), null)
})

test('adjustForHmkWeekend moves Saturday and Sunday to Monday', () => {
  const sat = new Date(2026, 9, 17) // 2026-10-17 Saturday
  const sun = new Date(2026, 9, 18) // 2026-10-18 Sunday
  const fri = new Date(2026, 9, 16) // 2026-10-16 Friday

  assert.equal(adjustForHmkWeekend(sat).getDate(), 19)
  assert.equal(adjustForHmkWeekend(sun).getDate(), 19)
  assert.equal(adjustForHmkWeekend(fri).getDate(), 16)
})

test('adjustForAdliTatil extends deadlines falling in judicial recess to Sept 7 (or Monday)', () => {
  const inRecess = new Date(2026, 7, 10) // Aug 10, 2026
  const adjusted = adjustForAdliTatil(inRecess)
  assert.equal(adjusted.getFullYear(), 2026)
  assert.equal(adjusted.getMonth(), 8) // September
  assert.equal(adjusted.getDate(), 7) // Monday Sept 7, 2026
})

test('parseCourtMinute extracts court, file_no, deadlines, and next hearing', () => {
  const sample = `T.C. ANKARA 4. ASLİYE TİCARET MAHKEMESİ
ESAS NO : 2024/245 Esas
Celse Tarihi: 15/10/2026

GEREĞİ DÜŞÜNÜLDÜ :
1- Davacı vekiline bilirkişi raporuna karşı beyan ve itirazlarını bildirmek üzere iki haftalık kesin süre verilmesine,
2- Davalıya ek delillerini sunmak üzere 1 aylık süre tanınmasına,
3- Bir sonraki duruşmanın 18/02/2027 günü saat 10:45'e bırakılmasına karar verildi.`

  const result = parseCourtMinute(sample, { applyAdliTatil: true })

  assert.equal(result.courtInfo.court, 'ANKARA 4. ASLİYE TİCARET MAHKEMESİ')
  assert.equal(result.courtInfo.file_no, '2024/245 E.')
  assert.equal(result.courtInfo.hearing_date, '2026-10-15')
  assert.equal(result.items.length, 3)

  const definite = result.items.find((i) => i.title.includes('İtiraz') || i.is_definite_deadline)
  assert.ok(definite)
  assert.equal(definite.target_date, '2026-10-29')
  assert.equal(definite.is_definite_deadline, true)

  const monthly = result.items.find((i) => i.title.includes('Delil'))
  assert.ok(monthly)
  assert.equal(monthly.target_date, '2026-11-16') // Nov 15, 2026 is Sunday -> Monday Nov 16

  const hearing = result.items.find((i) => i.event_type === 'DURUSMA')
  assert.ok(hearing)
  assert.equal(hearing.target_date, '2027-02-18')
  assert.equal(hearing.target_time, '10:45')
})

test('parseCourtMinute formats monthly label as Aylık Süre and applies adli tatil to deposit fallback', () => {
  const sample = `Celse Tarihi: 10/07/2026
GEREĞİ DÜŞÜNÜLDÜ :
1- Tarafa 1 aylık süre verilmesine,
2- 3.000 TL bilirkişi avansının yatırılmasına karar verildi.`

  const result = parseCourtMinute(sample, { applyAdliTatil: true })
  const monthly = result.items.find((i) => i.title.includes('Aylık Süre'))
  assert.ok(monthly)
  assert.equal(monthly.target_date, '2026-09-07') // Aug 10 falls in adli tatil -> Sept 7

  const deposit = result.items.find((i) => i.title.includes('Avans'))
  assert.ok(deposit)
  assert.equal(deposit.target_date, '2026-09-07') // July 24 falls in adli tatil -> Sept 7
})
