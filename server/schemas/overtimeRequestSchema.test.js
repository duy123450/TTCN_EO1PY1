import assert from 'node:assert/strict'
import test from 'node:test'
import {
    approveOvertimeRequestSchema,
    submitOvertimeRequestSchema,
} from './overtimeRequestSchema.js'
import { parseVietnamLocalDateTime } from '../utils/overtimeTime.js'

const request = (startTime, endTime, overrides = {}) =>
    submitOvertimeRequestSchema.safeParse({
        start_time: startTime,
        end_time: endTime,
        reason: 'Worked beyond the assigned shift',
        ...overrides,
    })

test('overtime submission accepts normal, before-shift, and cross-midnight local intervals', () => {
    for (const [start, end] of [
        ['2026-03-10T18:00', '2026-03-10T20:00'],
        ['2026-03-10T05:00', '2026-03-10T07:00'],
        ['2026-03-10T22:00', '2026-03-11T01:00'],
    ]) {
        assert.equal(request(start, end).success, true)
    }

    assert.equal(
        parseVietnamLocalDateTime('2026-03-10T22:00').toISOString(),
        '2026-03-10T15:00:00.000Z',
    )
})

test('overtime submission rejects zero-length, reversed, invalid, and out-of-range intervals', () => {
    for (const [start, end] of [
        ['2026-03-10T22:00', '2026-03-10T22:00'],
        ['2026-03-11T01:00', '2026-03-10T22:00'],
        ['2026-02-29T22:00', '2026-03-01T01:00'],
        ['0999-12-31T23:00', '1000-01-01T01:00'],
        ['1000-01-01T00:00', '1000-01-01T01:00'],
    ]) {
        assert.equal(request(start, end).success, false, `${start} – ${end}`)
    }
    assert.equal(request('2024-02-29T22:00', '2024-03-01T01:00').success, true)
    assert.equal(request('1000-01-01T07:00', '1000-01-01T08:00').success, true)
    assert.equal(request('9999-12-31T23:58', '9999-12-31T23:59').success, true)
})

test('overtime submission requires a non-empty reason and rejects client employee IDs', () => {
    assert.equal(request('2026-03-10T18:00', '2026-03-10T19:00', {
        reason: '   ',
    }).success, false)
    assert.equal(request('2026-03-10T18:00', '2026-03-10T19:00', {
        employee_id: 999,
    }).success, false)
})

test('manager confirmation requires a positive integer number of minutes', () => {
    assert.equal(approveOvertimeRequestSchema.safeParse({
        confirmed_minutes: 60,
    }).success, true)
    for (const confirmedMinutes of [0, -1, 1.5, '60']) {
        assert.equal(approveOvertimeRequestSchema.safeParse({
            confirmed_minutes: confirmedMinutes,
        }).success, false)
    }
})
