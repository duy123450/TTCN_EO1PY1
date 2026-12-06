import assert from 'node:assert/strict'
import test from 'node:test'
import {
    leaveRequestIdSchema,
    leaveRequestListQuerySchema,
    submitLeaveRequestSchema,
} from './leaveRequestSchema.js'

test('leave requests accept inclusive full-day date ranges and trimmed reasons', () => {
    const result = submitLeaveRequestSchema.safeParse({
        start_date: '2026-11-20',
        end_date: '2026-11-20',
        reason: '  Personal leave  ',
    })

    assert.equal(result.success, true)
    assert.deepEqual(result.data, {
        start_date: '2026-11-20',
        end_date: '2026-11-20',
        reason: 'Personal leave',
    })
})

test('leave requests reject invalid dates, reversed ranges, and empty reasons', () => {
    for (const body of [
        {
            start_date: '2026-02-29',
            end_date: '2026-03-01',
            reason: 'Reason',
        },
        {
            start_date: '0999-12-31',
            end_date: '1000-01-01',
            reason: 'Reason',
        },
        {
            start_date: '0000-02-29',
            end_date: '0000-02-29',
            reason: 'Reason',
        },
        {
            start_date: '2026-11-21',
            end_date: '2026-11-20',
            reason: 'Reason',
        },
        {
            start_date: '2026-11-20',
            end_date: '2026-11-21',
            reason: '  ',
        },
    ]) {
        assert.equal(submitLeaveRequestSchema.safeParse(body).success, false)
    }
})

test('leave requests accept MySQL DATETIME boundary dates and valid leap days', () => {
    for (const date of [
        '1000-01-01',
        '2024-02-29',
        '2026-11-20',
        '9999-12-31',
    ]) {
        assert.equal(
            submitLeaveRequestSchema.safeParse({
                start_date: date,
                end_date: date,
                reason: 'Reason',
            }).success,
            true,
            `${date} should be accepted`,
        )
    }
    assert.equal(
        submitLeaveRequestSchema.safeParse({
            start_date: '1900-02-29',
            end_date: '1900-02-29',
            reason: 'Reason',
        }).success,
        false,
    )
})

test('leave request schemas reject client-supplied employee IDs and invalid filters', () => {
    assert.equal(
        submitLeaveRequestSchema.safeParse({
            start_date: '2026-11-20',
            end_date: '2026-11-20',
            reason: 'Reason',
            employee_id: 999,
        }).success,
        false,
    )
    assert.equal(
        leaveRequestListQuerySchema.safeParse({ status: 'PENDING' }).success,
        true,
    )
    assert.equal(
        leaveRequestListQuerySchema.safeParse({ employee_id: 999 }).success,
        false,
    )
    assert.equal(
        leaveRequestIdSchema.safeParse({ request_id: '14' }).success,
        true,
    )
    assert.equal(
        leaveRequestIdSchema.safeParse({ request_id: '0' }).success,
        false,
    )
})
