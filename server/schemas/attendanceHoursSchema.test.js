import assert from 'node:assert/strict'
import test from 'node:test'
import { attendanceHoursQuerySchema } from './attendanceHoursSchema.js'

test('accepts a valid inclusive attendance period', () => {
    assert.equal(
        attendanceHoursQuerySchema.safeParse({
            start_date: '2026-03-01',
            end_date: '2026-03-31',
        }).success,
        true,
    )
})

test('rejects invalid, reversed, and incomplete attendance periods', () => {
    for (const query of [
        { start_date: '2026-02-29', end_date: '2026-03-31' },
        { start_date: '2026-04-01', end_date: '2026-03-31' },
        { start_date: '2026-03-01' },
    ]) {
        assert.equal(attendanceHoursQuerySchema.safeParse(query).success, false)
    }
})
