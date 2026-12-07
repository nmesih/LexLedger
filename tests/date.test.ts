import test from 'node:test'
import assert from 'node:assert/strict'
import { addMonthsSafe, parseYmdLocal, toLocalYmd } from '../src/renderer/src/utils/date'

test('addMonthsSafe clamps month-end dates without rolling into next month', () => {
  const jan31 = new Date(2026, 0, 31)
  const feb = addMonthsSafe(jan31, 1)
  assert.equal(toLocalYmd(feb), '2026-02-28')

  const leapJan31 = new Date(2024, 0, 31)
  const leapFeb = addMonthsSafe(leapJan31, 1)
  assert.equal(toLocalYmd(leapFeb), '2024-02-29')
})

test('parseYmdLocal parses YYYY-MM-DD in local time', () => {
  const d = parseYmdLocal('2026-12-07')
  assert.equal(d.getFullYear(), 2026)
  assert.equal(d.getMonth(), 11)
  assert.equal(d.getDate(), 7)
})
