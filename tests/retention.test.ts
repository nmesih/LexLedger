import test from 'node:test'
import assert from 'node:assert/strict'
import { parseBackupTimestamp, selectBackupsToDelete } from '../src/main/retention'

const NOW = new Date(2026, 11, 8, 18, 0, 0)

test('a busy hour of edits does not wipe out older daily/monthly restore points', () => {
  const items: { id: string; time: Date }[] = []
  // 200 backups within the last hour (one every ~18 seconds)
  for (let i = 0; i < 200; i++) {
    items.push({ id: `burst-${i}`, time: new Date(NOW.getTime() - i * 18_000) })
  }
  items.push({ id: 'yesterday', time: new Date(2026, 11, 7, 10, 0, 0) })
  items.push({ id: 'last-week', time: new Date(2026, 11, 1, 9, 0, 0) })
  items.push({ id: 'last-month', time: new Date(2026, 10, 15, 9, 0, 0) })
  items.push({ id: 'five-months-ago', time: new Date(2026, 6, 15, 9, 0, 0) })

  const toDelete = new Set(selectBackupsToDelete(items, NOW))

  for (const id of ['yesterday', 'last-week', 'last-month', 'five-months-ago']) {
    assert.equal(toDelete.has(id), false, `${id} must be kept`)
  }
  // newest 5 are always kept
  for (let i = 0; i < 5; i++) assert.equal(toDelete.has(`burst-${i}`), false)
  // the burst collapses to a handful of points, not 200
  const keptBurst = items.filter((x) => x.id.startsWith('burst-') && !toDelete.has(x.id)).length
  assert.ok(keptBurst <= 7, `kept ${keptBurst} burst backups`)
})

test('keeps one backup per day for 30 days and drops extra same-day copies', () => {
  const items: { id: string; time: Date }[] = []
  for (let d = 2; d <= 40; d++) {
    const base = new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate() - d, 9, 0, 0)
    items.push({ id: `d${d}-a`, time: base })
    items.push({ id: `d${d}-b`, time: new Date(base.getTime() + 2 * 3_600_000) })
  }
  const toDelete = new Set(selectBackupsToDelete(items, NOW))
  // day 10: newest copy kept, older copy deleted
  assert.equal(toDelete.has('d10-b'), false)
  assert.equal(toDelete.has('d10-a'), true)
  // day 35 is beyond the daily window: only the month's newest survives
  assert.equal(toDelete.has('d35-a'), true)
})

test('parseBackupTimestamp reads local timestamps from backup filenames', () => {
  const d = parseBackupTimestamp('lexledger_backup_2026-12-08_09-05-07.db.enc')
  assert.ok(d)
  assert.equal(d!.getHours(), 9)
  assert.equal(d!.getDate(), 8)
  assert.equal(parseBackupTimestamp('lexledger_guncel.db'), null)
})
