import assert from 'node:assert/strict'
import test from 'node:test'
import {
    employeeShiftListQuerySchema,
    managerShiftListQuerySchema,
    shiftCreateBodySchema,
    shiftPublishBodySchema,
} from './shiftSchema.js'

const validWeek = {
    week_start: '2026-11-30',
    week_end: '2026-12-06',
}

test('shift listing retains ordered date-range support and publishing requires a full week', () => {
    assert.equal(managerShiftListQuerySchema.safeParse(validWeek).success, true)
    assert.equal(employeeShiftListQuerySchema.safeParse(validWeek).success, true)
    assert.equal(shiftPublishBodySchema.safeParse(validWeek).success, true)

    const invalidWeeks = [
        { week_start: '2026-12-01', week_end: '2026-12-07' },
        { week_start: '2026-11-30', week_end: '2026-12-05' },
        { week_start: '2026-11-30', week_end: '2026-12-13' },
    ]

    for (const week of invalidWeeks) {
        assert.equal(
            managerShiftListQuerySchema.safeParse(week).success,
            week.week_start <= week.week_end,
        )
        assert.equal(
            employeeShiftListQuerySchema.safeParse(week).success,
            week.week_start <= week.week_end,
        )
        assert.equal(shiftPublishBodySchema.safeParse(week).success, false)
    }
})

test('shift creation validates time ordering and date fields', () => {
    const base = {
        employee_id: 7,
        work_date: '2026-12-01',
        start_time: '09:00',
        end_time: '17:00',
    }

    assert.equal(shiftCreateBodySchema.safeParse(base).success, true)
    assert.equal(
        shiftCreateBodySchema.safeParse({ ...base, end_time: '09:00' }).success,
        false,
    )
})
