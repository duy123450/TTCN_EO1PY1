import assert from 'node:assert/strict'
import test from 'node:test'
import pool from '../config/db.js'
import { getAttendanceHoursSummary } from './attendanceHoursController.js'
import {
    calculatePayrollDrafts,
    createPayrollPeriod,
} from '../services/payrollCalculation.js'
import {
    parseVietnamLocalDateTime,
    toUtcMysqlDateTime,
} from '../utils/overtimeTime.js'

const makeResponse = () => ({
    statusCode: 200,
    body: null,
    status(code) {
        this.statusCode = code
        return this
    },
    json(body) {
        this.body = body
        return this
    },
})

const parseUtc = (value) => Date.parse(`${value.replace(' ', 'T')}Z`)

const storedOvertimeTimestamp = (value) => {
    const parsed = parseVietnamLocalDateTime(value)
    assert.ok(parsed, `Expected a valid Vietnam-local timestamp: ${value}`)
    return toUtcMysqlDateTime(parsed)
}

const makeRequest = (overrides = {}) => ({
    user: { user_id: 501, role: 'MANAGER' },
    validated: {
        query: { start_date: '2026-03-01', end_date: '2026-03-31' },
    },
    ...overrides,
})

test('preserves UC-15 details and exposes matching totals without identifiers in aggregate mode', async (t) => {
    const statements = []
    const employees = [
        { employee_id: 1, full_name: 'Nhân viên Một' },
        { employee_id: 2, full_name: 'Nhân viên Hai' },
        { employee_id: 3, full_name: 'Nhân viên Ba' },
    ]
    const attendanceRecords = [
        {
            attendance_id: 11,
            employee_id: 1,
            check_in: '2026-03-01 01:00:00',
            check_out: '2026-03-01 09:00:00',
            working_minutes: 480,
            attendance_status: 'VALID',
            has_pending_correction: 0,
        },
        {
            attendance_id: 12,
            employee_id: 1,
            check_in: '2026-03-02 01:00:00',
            check_out: null,
            working_minutes: null,
            attendance_status: 'INCOMPLETE',
            has_pending_correction: 0,
        },
        {
            attendance_id: 13,
            employee_id: 2,
            check_in: '2026-03-03 01:00:00',
            check_out: '2026-03-03 03:00:00',
            working_minutes: 120,
            attendance_status: 'CORRECTED',
            has_pending_correction: 1,
        },
        {
            attendance_id: 14,
            employee_id: 1,
            check_in: '2026-03-31 17:00:00',
            check_out: '2026-03-31 18:00:00',
            working_minutes: 60,
            attendance_status: 'VALID',
            has_pending_correction: 0,
        },
        {
            attendance_id: 15,
            employee_id: 1,
            check_in: '2026-02-28 16:00:00',
            check_out: '2026-02-28 17:30:00',
            working_minutes: 90,
            attendance_status: 'VALID',
            has_pending_correction: 0,
        },
        {
            attendance_id: 16,
            employee_id: 2,
            check_in: '2026-02-28 17:00:00',
            check_out: '2026-02-28 18:00:00',
            working_minutes: 60,
            attendance_status: 'VALID',
            has_pending_correction: 0,
        },
        {
            attendance_id: 17,
            employee_id: 1,
            check_in: '2026-03-04 01:00:00',
            check_out: '2026-03-04 03:00:00',
            working_minutes: 119,
            attendance_status: 'VALID',
            has_pending_correction: 0,
        },
    ]
    const overtimeRecords = [
        {
            request_id: 21,
            employee_id: 1,
            start_time: '2026-03-10 10:00:00',
            end_time: '2026-03-10 11:30:00',
            status: 'APPROVED',
            confirmed_minutes: 90,
            reviewed_by: 501,
            reviewed_at: '2026-03-10 12:00:00',
        },
        {
            request_id: 22,
            employee_id: 1,
            start_time: '2026-03-11 10:00:00',
            end_time: '2026-03-11 11:00:00',
            status: 'PENDING',
            confirmed_minutes: null,
            reviewed_by: null,
            reviewed_at: null,
        },
        {
            request_id: 23,
            employee_id: 2,
            start_time: '2026-03-12 10:00:00',
            end_time: '2026-03-12 11:00:00',
            status: 'REJECTED',
            confirmed_minutes: null,
            reviewed_by: 501,
            reviewed_at: '2026-03-12 12:00:00',
        },
    ]

    t.mock.method(pool, 'execute', async (sql, params = []) => {
        const statement = sql.replace(/\s+/g, ' ').trim().toLowerCase()
        statements.push({ statement, params })
        if (statement.startsWith('select e.employee_id, e.full_name')) {
            return [employees]
        }
        if (statement.includes('from attendance a')) {
            const [end, start] = params
            return [
                attendanceRecords.filter((record) => {
                    const checkIn = parseUtc(record.check_in)
                    const checkOut =
                        record.check_out == null
                            ? null
                            : parseUtc(record.check_out)
                    return (
                        checkIn < parseUtc(end) &&
                        (checkOut == null || checkOut > parseUtc(start))
                    )
                }),
            ]
        }
        if (statement.includes('from requests r')) {
            const [end, start] = params
            return [
                overtimeRecords.filter((record) => {
                    const recordStart = parseUtc(record.start_time)
                    const recordEnd = parseUtc(record.end_time)
                    return recordStart < parseUtc(end) && recordEnd > parseUtc(start)
                }),
            ]
        }
        throw new Error(`Unexpected SQL in attendance hours test: ${statement}`)
    })

    const response = makeResponse()
    await getAttendanceHoursSummary(makeRequest(), response)

    assert.equal(response.statusCode, 200)
    const summaries = new Map(
        response.body.data.employees.map((employee) => [
            employee.employee_id,
            employee,
        ]),
    )
    assert.equal(summaries.get(1).regular_working_minutes, 480)
    assert.equal(summaries.get(1).confirmed_overtime_minutes, 90)
    assert.equal(summaries.get(2).regular_working_minutes, 60)
    assert.equal(summaries.get(2).confirmed_overtime_minutes, 0)
    assert.equal(summaries.get(3).regular_working_minutes, 0)
    assert.equal(summaries.get(3).confirmed_overtime_minutes, 0)
    assert.equal(summaries.get(3).attendance_record_count, 0)
    assert.ok(
        summaries.get(1).warnings.some(
            (warning) => warning.code === 'MISSING_CHECK_OUT',
        ),
    )
    assert.ok(
        summaries.get(1).warnings.some(
            (warning) => warning.code === 'ATTENDANCE_PERIOD_BOUNDARY',
        ),
    )
    assert.ok(
        summaries.get(1).warnings.some(
            (warning) => warning.code === 'WORKING_MINUTES_MISMATCH',
        ),
    )
    assert.ok(
        summaries.get(1).warnings.some(
            (warning) => warning.code === 'OVERTIME_NOT_APPROVED',
        ),
    )
    assert.ok(
        summaries.get(2).warnings.some(
            (warning) => warning.code === 'CORRECTION_PENDING',
        ),
    )
    assert.ok(
        summaries.get(2).warnings.some(
            (warning) => warning.code === 'OVERTIME_NOT_APPROVED',
        ),
    )
    assert.deepEqual(statements[1].params, [
        '2026-03-31 17:00:00',
        '2026-02-28 17:00:00',
    ])
    assert.deepEqual(response.body.data.period, {
        start_date: '2026-03-01',
        end_date: '2026-03-31',
    })

    const aggregateResponse = makeResponse()
    await getAttendanceHoursSummary(
        makeRequest({
            validated: {
                query: {
                    start_date: '2026-03-01',
                    end_date: '2026-03-31',
                    aggregate: 'true',
                },
            },
        }),
        aggregateResponse,
    )

    const warningEntries = response.body.data.employees.flatMap((employee) =>
        employee.warnings.map(({ code, message }) => ({ code, message })),
    )
    assert.equal(aggregateResponse.statusCode, 200)
    assert.deepEqual(aggregateResponse.body.data, {
        period: { start_date: '2026-03-01', end_date: '2026-03-31' },
        regular_working_minutes: 540,
        confirmed_overtime_minutes: 90,
        attendance_record_count: 6,
        confirmed_overtime_record_count: 1,
        warnings: warningEntries,
    })
    assert.doesNotMatch(
        JSON.stringify(aggregateResponse.body.data),
        /employee_id|full_name|attendance_id|request_id/,
    )
})

test('excludes confirmed overtime minutes outside the period and overlapping overtime', async (t) => {
    const employees = [{ employee_id: 1, full_name: 'Nhân viên Một' }]
    const overtimeRecords = [
        {
            request_id: 31,
            employee_id: 1,
            start_time: storedOvertimeTimestamp('2026-02-28T23:30:00'),
            end_time: storedOvertimeTimestamp('2026-03-01T00:30:00'),
            status: 'APPROVED',
            confirmed_minutes: 30,
            reviewed_by: 501,
            reviewed_at: '2026-03-01 00:00:00',
        },
        {
            request_id: 32,
            employee_id: 1,
            start_time: '2026-03-10 10:00:00',
            end_time: '2026-03-10 11:00:00',
            status: 'APPROVED',
            confirmed_minutes: 60,
            reviewed_by: 501,
            reviewed_at: '2026-03-10 12:00:00',
        },
        {
            request_id: 33,
            employee_id: 1,
            start_time: '2026-03-10 10:30:00',
            end_time: '2026-03-10 11:30:00',
            status: 'APPROVED',
            confirmed_minutes: 60,
            reviewed_by: 501,
            reviewed_at: '2026-03-10 12:00:00',
        },
    ]

    t.mock.method(pool, 'execute', async (sql) => {
        const statement = sql.replace(/\s+/g, ' ').trim().toLowerCase()
        if (statement.startsWith('select e.employee_id, e.full_name')) {
            return [employees]
        }
        if (statement.includes('from attendance a')) return [[]]
        if (statement.includes('from requests r')) return [overtimeRecords]
        throw new Error(`Unexpected SQL in attendance hours test: ${statement}`)
    })

    const response = makeResponse()
    await getAttendanceHoursSummary(makeRequest(), response)

    const employee = response.body.data.employees[0]
    assert.equal(employee.confirmed_overtime_minutes, 0)
    assert.ok(
        employee.warnings.every(
            (warning) => warning.code !== 'OVERTIME_PERIOD_BOUNDARY',
        ),
    )
    assert.equal(
        employee.warnings.filter(
            (warning) => warning.code === 'OVERTIME_OVERLAP',
        ).length,
        2,
    )
})

test('allocates approved overtime consistently with payroll across adjacent periods', async (t) => {
    const employee = {
        employee_id: 1,
        full_name: 'Nhân viên Một',
        employee_type: 'PART_TIME',
        start_date: '2025-01-01',
        employment_status: 'ACTIVE',
        probation_status: 'PASSED',
    }
    const overtimeRecords = [
        {
            request_id: 41,
            employee_id: 1,
            start_time: storedOvertimeTimestamp('2026-03-31T23:00:00'),
            end_time: storedOvertimeTimestamp('2026-04-01T01:00:00'),
            status: 'APPROVED',
            confirmed_minutes: 120,
            reviewed_by: 501,
            reviewed_at: '2026-03-31 18:00:00',
        },
        {
            request_id: 42,
            employee_id: 1,
            start_time: storedOvertimeTimestamp('2026-03-31T23:00:00'),
            end_time: storedOvertimeTimestamp('2026-04-01T01:00:00'),
            status: 'PENDING',
            confirmed_minutes: null,
            reviewed_by: null,
            reviewed_at: null,
        },
        {
            request_id: 43,
            employee_id: 1,
            start_time: storedOvertimeTimestamp('2026-03-31T23:00:00'),
            end_time: storedOvertimeTimestamp('2026-04-01T01:00:00'),
            status: 'REJECTED',
            confirmed_minutes: null,
            reviewed_by: 501,
            reviewed_at: '2026-03-31 18:00:00',
        },
    ]

    t.mock.method(pool, 'execute', async (sql, params = []) => {
        const statement = sql.replace(/\s+/g, ' ').trim().toLowerCase()
        if (statement.startsWith('select e.employee_id, e.full_name')) {
            return [[employee]]
        }
        if (statement.includes('from attendance a')) return [[]]
        if (statement.includes('from requests r')) {
            const [end, start] = params
            return [
                overtimeRecords.filter((record) => {
                    const recordStart = parseUtc(record.start_time)
                    const recordEnd = parseUtc(record.end_time)
                    return recordStart < parseUtc(end) && recordEnd > parseUtc(start)
                }),
            ]
        }
        throw new Error(`Unexpected SQL in attendance hours test: ${statement}`)
    })

    let allocatedAcrossPeriods = 0
    for (const [month, endDate, expectedMinutes] of [
        ['2026-03', '2026-03-31', 60],
        ['2026-04', '2026-04-30', 60],
    ]) {
        const response = makeResponse()
        await getAttendanceHoursSummary(
            makeRequest({
                validated: {
                    query: {
                        start_date: `${month}-01`,
                        end_date: endDate,
                    },
                },
            }),
            response,
        )

        const aggregateMinutes =
            response.body.data.employees[0].confirmed_overtime_minutes
        const payroll = calculatePayrollDrafts({
            employees: [employee],
            attendanceRecords: [],
            overtimeRecords,
            salaryConfigs: [],
            period: createPayrollPeriod(month),
        })[0]

        assert.equal(aggregateMinutes, expectedMinutes)
        assert.equal(payroll.confirmed_overtime_minutes, expectedMinutes)
        assert.equal(
            response.body.data.employees[0].confirmed_overtime_record_count,
            1,
        )
        assert.ok(
            response.body.data.employees[0].warnings.some(
                (warning) => warning.code === 'OVERTIME_NOT_APPROVED',
            ),
        )
        assert.ok(
            payroll.warnings.some((warning) => warning.code === 'OVERTIME_REVIEW'),
        )
        allocatedAcrossPeriods += aggregateMinutes
    }

    assert.equal(allocatedAcrossPeriods, 120)
})
