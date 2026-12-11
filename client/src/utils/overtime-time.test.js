import assert from 'node:assert/strict'
import { test } from 'vitest'
import {
  getOvertimeDurationMinutes,
  parseVietnamLocalDateTime,
  toVietnamDateTimeLocal,
} from './overtime-time.js'

test('parses valid Vietnam-local dates and rejects invalid calendar dates', () => {
  assert.equal(
    new Date(parseVietnamLocalDateTime('2026-03-10T22:00')).toISOString(),
    '2026-03-10T15:00:00.000Z',
  )
  assert.equal(parseVietnamLocalDateTime('2026-02-29T10:00'), null)
  assert.equal(parseVietnamLocalDateTime('0999-12-31T23:59'), null)
  assert.equal(parseVietnamLocalDateTime('2024-02-29T10:00') != null, true)
})

test('converts UTC values for Vietnam-local inputs and calculates overnight duration', () => {
  assert.equal(
    toVietnamDateTimeLocal('2026-03-10 15:00:00'),
    '2026-03-10T22:00',
  )
  assert.equal(
    getOvertimeDurationMinutes('2026-03-10T22:00', '2026-03-11T01:00'),
    180,
  )
  assert.equal(
    getOvertimeDurationMinutes('2026-03-10T10:00', '2026-03-10T10:00'),
    0,
  )
})
