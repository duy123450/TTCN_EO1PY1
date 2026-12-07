import assert from 'node:assert/strict'
import test from 'node:test'
import {
    confirmShiftExchangeBodySchema,
    createShiftExchangeBodySchema,
    shiftExchangeListQuerySchema,
    volunteerShiftExchangeBodySchema,
} from './shiftExchangeSchema.js'

test('shift exchange creation accepts full and partial intervals', () => {
    assert.deepEqual(
        createShiftExchangeBodySchema.parse({
            shift_id: '12',
            start_time: '09:00',
            end_time: '17:00',
        }),
        { shift_id: 12, start_time: '09:00:00', end_time: '17:00:00' },
    )
    assert.deepEqual(
        createShiftExchangeBodySchema.parse({
            shift_id: 12,
            start_time: '10:15:00',
            end_time: '12:45:00',
        }),
        { shift_id: 12, start_time: '10:15:00', end_time: '12:45:00' },
    )
})

test('shift exchange schemas reject empty, reversed, and out-of-shape intervals', () => {
    for (const [start_time, end_time] of [
        ['09:00', '09:00'],
        ['10:00', '09:00'],
        ['', '12:00'],
    ]) {
        assert.equal(
            createShiftExchangeBodySchema.safeParse({
                shift_id: 12,
                start_time,
                end_time,
            }).success,
            false,
        )
    }

    assert.equal(
        volunteerShiftExchangeBodySchema.safeParse({
            start_time: '09:00',
            end_time: '10:00',
            employee_id: 99,
        }).success,
        false,
    )
    assert.equal(
        confirmShiftExchangeBodySchema.safeParse({
            decision: 'APPROVED',
        }).success,
        false,
    )
})

test('shift exchange list requires an ordered date range', () => {
    assert.equal(
        shiftExchangeListQuerySchema.safeParse({
            week_start: '2026-12-07',
            week_end: '2026-12-13',
        }).success,
        true,
    )
    assert.equal(
        shiftExchangeListQuerySchema.safeParse({
            week_start: '2026-12-14',
            week_end: '2026-12-13',
        }).success,
        false,
    )
})
