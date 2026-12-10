import assert from 'node:assert/strict'
import test from 'node:test'
import {
    calculatePayrollDrafts,
    createPayrollPeriod,
} from './payrollCalculation.js'
import {
    parseVietnamLocalDateTime,
    toUtcMysqlDateTime,
} from '../utils/overtimeTime.js'

const period = createPayrollPeriod('2026-03')

const employee = (overrides = {}) => ({
    employee_id: 10,
    full_name: 'Nguyễn An',
    employee_type: 'PART_TIME',
    start_date: '2025-01-01',
    employment_status: 'ACTIVE',
    probation_status: 'PASSED',
    ...overrides,
})

const config = (overrides = {}) => ({
    config_id: 1,
    employee_type: 'PART_TIME',
    hourly_rate: '23000.00',
    probation_hourly_rate: '20000.00',
    effective_from: '2026-01-01',
    effective_to: null,
    ...overrides,
})

const attendance = (overrides = {}) => ({
    attendance_id: 20,
    employee_id: 10,
    check_in: '2026-03-01 01:00:00',
    check_out: '2026-03-01 02:00:00',
    working_minutes: 60,
    attendance_status: 'VALID',
    work_date: '2026-03-01',
    has_pending_correction: 0,
    ...overrides,
})

const overtime = (overrides = {}) => ({
    request_id: 30,
    employee_id: 10,
    start_time: '2026-03-10 10:00:00',
    end_time: '2026-03-10 11:30:00',
    status: 'APPROVED',
    confirmed_minutes: 90,
    reviewed_by: 501,
    reviewed_at: '2026-03-10 12:00:00',
    ...overrides,
})

const calculate = ({
    employees = [employee()],
    attendanceRecords = [attendance()],
    overtimeRecords = [],
    salaryConfigs = [config()],
    period: payrollPeriod = period,
} = {}) =>
    calculatePayrollDrafts({
        employees,
        attendanceRecords,
        overtimeRecords,
        salaryConfigs,
        period: payrollPeriod,
    })

const hasWarning = (payroll, code) =>
    payroll.warnings.some((warning) => warning.code === code)

const storedOvertimeTimestamp = (value) => {
    const parsed = parseVietnamLocalDateTime(value)
    assert.ok(parsed, `Expected a valid Vietnam-local timestamp: ${value}`)
    return toUtcMysqlDateTime(parsed)
}

test('calendar payroll period is full month and payday is the fifth of the next month', () => {
    assert.deepEqual(
        {
            start_date: period.start_date,
            end_date: period.end_date,
            payday: period.payday,
        },
        {
            start_date: '2026-03-01',
            end_date: '2026-03-31',
            payday: '2026-04-05',
        },
    )
})

test('rejects invalid payroll month values', () => {
    assert.equal(createPayrollPeriod('2026-00'), null)
    assert.equal(createPayrollPeriod('2026-13'), null)
    assert.equal(createPayrollPeriod('March 2026'), null)
})

test('calculates only validated working minutes using the rate effective on each work date', () => {
    const payroll = calculate({
        attendanceRecords: [
            attendance({ attendance_id: 20, work_date: '2026-03-01' }),
            attendance({
                attendance_id: 21,
                check_in: '2026-03-15 01:00:00',
                check_out: '2026-03-15 02:00:00',
                work_date: '2026-03-15',
            }),
        ],
        salaryConfigs: [
            config({
                config_id: 1,
                hourly_rate: '23000.00',
                effective_to: '2026-03-14',
            }),
            config({
                config_id: 2,
                hourly_rate: '25000.00',
                effective_from: '2026-03-15',
            }),
        ],
    })[0]

    assert.equal(payroll.regular_working_minutes, 120)
    assert.equal(payroll.gross_salary, '48000.00')
    assert.deepEqual(
        payroll.details.map(({ amount, source_type }) => [amount, source_type]),
        [
            ['23000.00', 'CALCULATED'],
            ['25000.00', 'CALCULATED'],
        ],
    )
})

test('uses probation rate for the first month and flags untracked experience days', () => {
    const payroll = calculate({
        employees: [
            employee({
                start_date: '2026-03-01',
                probation_status: 'IN_PROGRESS',
            }),
        ],
    })[0]

    assert.equal(payroll.gross_salary, '20000.00')
    assert.equal(payroll.details[0].item_name, 'Lương giờ thử việc')
    assert.ok(hasWarning(payroll, 'EXPERIENCE_DAYS_REVIEW'))
})

test('applies probation and regular rates on their respective dates within one payroll month', () => {
    const payroll = calculate({
        employees: [
            employee({
                start_date: '2026-02-15',
                probation_status: 'PASSED',
            }),
        ],
        attendanceRecords: [
            attendance({
                attendance_id: 21,
                check_in: '2026-03-14 01:00:00',
                check_out: '2026-03-14 02:00:00',
                work_date: '2026-03-14',
            }),
            attendance({
                attendance_id: 22,
                check_in: '2026-03-15 01:00:00',
                check_out: '2026-03-15 02:00:00',
                work_date: '2026-03-15',
            }),
        ],
    })[0]

    assert.equal(payroll.gross_salary, '43000.00')
    assert.deepEqual(
        payroll.details.map(({ item_name, amount }) => [item_name, amount]),
        [
            ['Lương giờ thử việc', '20000.00'],
            ['Lương giờ thường', '23000.00'],
        ],
    )
})

test('flags missing salary coverage and does not invent an hourly amount', () => {
    const payroll = calculate({
        salaryConfigs: [
            config({
                effective_from: '2026-03-02',
                effective_to: null,
            }),
        ],
    })[0]

    assert.equal(payroll.gross_salary, '0.00')
    assert.equal(payroll.details.length, 0)
    assert.ok(hasWarning(payroll, 'SALARY_CONFIG_MISSING'))
})

test('does not guess between overlapping salary configurations', () => {
    const payroll = calculate({
        attendanceRecords: [
            attendance({
                check_in: '2026-03-15 01:00:00',
                check_out: '2026-03-15 02:00:00',
                work_date: '2026-03-15',
            }),
        ],
        salaryConfigs: [
            config({ config_id: 1 }),
            config({
                config_id: 2,
                hourly_rate: '25000.00',
                effective_from: '2026-03-15',
            }),
        ],
    })[0]

    assert.equal(payroll.gross_salary, '0.00')
    assert.ok(hasWarning(payroll, 'SALARY_CONFIG_MISSING'))
})

test('excludes incomplete, pending-correction, mismatched and overlapping attendance', () => {
    const payroll = calculate({
        attendanceRecords: [
            attendance({ attendance_id: 1 }),
            attendance({
                attendance_id: 2,
                check_in: '2026-03-02 01:00:00',
                check_out: null,
                working_minutes: null,
                attendance_status: 'INCOMPLETE',
                work_date: '2026-03-02',
            }),
            attendance({
                attendance_id: 3,
                check_in: '2026-03-03 01:00:00',
                check_out: '2026-03-03 02:00:00',
                work_date: '2026-03-03',
                has_pending_correction: 1,
            }),
            attendance({
                attendance_id: 4,
                check_in: '2026-03-04 01:00:00',
                check_out: '2026-03-04 02:00:00',
                working_minutes: 59,
                work_date: '2026-03-04',
            }),
            attendance({
                attendance_id: 5,
                check_in: '2026-03-05 01:00:00',
                check_out: '2026-03-05 03:00:00',
                working_minutes: 120,
                work_date: '2026-03-05',
            }),
            attendance({
                attendance_id: 6,
                check_in: '2026-03-05 02:00:00',
                check_out: '2026-03-05 04:00:00',
                working_minutes: 120,
                work_date: '2026-03-05',
            }),
        ],
    })[0]

    assert.equal(payroll.regular_working_minutes, 60)
    assert.equal(payroll.gross_salary, '23000.00')
    assert.ok(hasWarning(payroll, 'ATTENDANCE_INCOMPLETE'))
    assert.ok(hasWarning(payroll, 'CORRECTION_PENDING'))
    assert.ok(hasWarning(payroll, 'WORKING_MINUTES_MISMATCH'))
    assert.ok(hasWarning(payroll, 'ATTENDANCE_OVERLAP'))
})

test('excludes missing-check-in attendance while retaining valid attendance for the employee', () => {
    const payroll = calculate({
        attendanceRecords: [
            attendance({ attendance_id: 1 }),
            attendance({
                attendance_id: 2,
                check_in: null,
                check_out: '2026-03-02 02:00:00',
                working_minutes: null,
                attendance_status: 'INCOMPLETE',
                work_date: '2026-03-02',
            }),
        ],
    })[0]

    assert.equal(payroll.regular_working_minutes, 60)
    assert.equal(payroll.gross_salary, '23000.00')
    assert.ok(
        payroll.warnings.some(
            (warning) =>
                warning.code === 'ATTENDANCE_INCOMPLETE' &&
                warning.attendance_id === 2,
        ),
    )
})

test('warns for missing check-out and for attendance with both timestamps missing', () => {
    const payroll = calculate({
        attendanceRecords: [
            attendance({
                attendance_id: 2,
                check_out: null,
                working_minutes: null,
                attendance_status: 'INCOMPLETE',
                work_date: '2026-03-02',
            }),
            attendance({
                attendance_id: 3,
                check_in: null,
                check_out: null,
                working_minutes: null,
                attendance_status: 'INCOMPLETE',
                work_date: '2026-03-03',
            }),
        ],
    })[0]

    assert.equal(payroll.regular_working_minutes, 0)
    assert.equal(payroll.gross_salary, '0.00')
    for (const attendanceId of [2, 3]) {
        assert.ok(
            payroll.warnings.some(
                (warning) =>
                    warning.code === 'ATTENDANCE_INCOMPLETE' &&
                    warning.attendance_id === attendanceId,
            ),
        )
    }
})

test('reports only reviewed approved overtime minutes and never pays them automatically', () => {
    const payroll = calculate({
        overtimeRecords: [
            overtime(),
            overtime({
                request_id: 31,
                status: 'PENDING',
                confirmed_minutes: null,
                reviewed_by: null,
                reviewed_at: null,
            }),
        ],
    })[0]

    assert.equal(payroll.confirmed_overtime_minutes, 90)
    assert.equal(payroll.gross_salary, '23000.00')
    assert.ok(hasWarning(payroll, 'OVERTIME_REVIEW'))
    assert.ok(hasWarning(payroll, 'OVERTIME_PAY_POLICY'))
})

test('does not count approved overtime without complete reviewer confirmation', () => {
    const payroll = calculate({
        overtimeRecords: [
            overtime({
                reviewed_by: null,
            }),
        ],
    })[0]

    assert.equal(payroll.confirmed_overtime_minutes, 0)
    assert.equal(payroll.gross_salary, '23000.00')
    assert.ok(hasWarning(payroll, 'OVERTIME_REVIEW'))
})

test('allocates only chronologically confirmed overtime minutes to each monthly period', () => {
    const spanningMonthEnd = {
        start_time: storedOvertimeTimestamp('2026-03-31T23:00:00'),
        end_time: storedOvertimeTimestamp('2026-04-01T01:00:00'),
        confirmed_minutes: 120,
    }
    const spanningMonthStart = {
        start_time: storedOvertimeTimestamp('2026-02-28T23:00:00'),
        end_time: storedOvertimeTimestamp('2026-03-01T01:00:00'),
        confirmed_minutes: 120,
    }
    const cases = [
        {
            month: '2026-03',
            record: {
                start_time: storedOvertimeTimestamp('2026-03-10T10:00:00'),
                end_time: storedOvertimeTimestamp('2026-03-10T11:00:00'),
                confirmed_minutes: 60,
            },
            expected: 60,
        },
        {
            month: '2026-03',
            record: {
                start_time: storedOvertimeTimestamp('2026-04-02T10:00:00'),
                end_time: storedOvertimeTimestamp('2026-04-02T11:00:00'),
                confirmed_minutes: 60,
            },
            expected: 0,
        },
        {
            month: '2026-03',
            record: spanningMonthEnd,
            expected: 60,
        },
        {
            month: '2026-04',
            record: spanningMonthEnd,
            expected: 60,
        },
        {
            month: '2026-02',
            record: spanningMonthStart,
            expected: 60,
        },
        {
            month: '2026-03',
            record: spanningMonthStart,
            expected: 60,
        },
        {
            month: '2026-03',
            record: {
                start_time: storedOvertimeTimestamp('2026-03-31T23:00:00'),
                end_time: storedOvertimeTimestamp('2026-04-01T00:00:00'),
                confirmed_minutes: 60,
            },
            expected: 60,
        },
        {
            month: '2026-04',
            record: {
                start_time: storedOvertimeTimestamp('2026-03-31T23:00:00'),
                end_time: storedOvertimeTimestamp('2026-04-01T00:00:00'),
                confirmed_minutes: 60,
            },
            expected: 0,
        },
        {
            month: '2026-03',
            record: {
                start_time: storedOvertimeTimestamp('2026-03-31T23:30:00'),
                end_time: storedOvertimeTimestamp('2026-04-01T00:30:00'),
                confirmed_minutes: 30,
            },
            expected: 30,
        },
        {
            month: '2026-04',
            record: {
                start_time: storedOvertimeTimestamp('2026-03-31T23:30:00'),
                end_time: storedOvertimeTimestamp('2026-04-01T00:30:00'),
                confirmed_minutes: 30,
            },
            expected: 0,
        },
        {
            month: '2026-03',
            record: {
                start_time: storedOvertimeTimestamp('2026-03-31T23:30:00'),
                end_time: storedOvertimeTimestamp('2026-04-01T00:30:00'),
                confirmed_minutes: 60,
            },
            expected: 30,
        },
        {
            month: '2026-04',
            record: {
                start_time: storedOvertimeTimestamp('2026-03-31T23:30:00'),
                end_time: storedOvertimeTimestamp('2026-04-01T00:30:00'),
                confirmed_minutes: 60,
            },
            expected: 30,
        },
    ]

    for (const { month, record, expected } of cases) {
        const payroll = calculate({
            period: createPayrollPeriod(month),
            overtimeRecords: [overtime(record)],
        })[0]
        assert.equal(
            payroll.confirmed_overtime_minutes,
            expected,
            `${month} allocation for ${record.start_time}–${record.end_time}`,
        )
    }
})

test('excludes unconfirmed overtime that crosses a monthly boundary', () => {
    for (const status of ['PENDING', 'REJECTED']) {
        const payroll = calculate({
            overtimeRecords: [
                overtime({
                    start_time: storedOvertimeTimestamp('2026-03-31T23:00:00'),
                    end_time: storedOvertimeTimestamp('2026-04-01T01:00:00'),
                    status,
                    confirmed_minutes: null,
                    reviewed_by: status === 'REJECTED' ? 501 : null,
                    reviewed_at: status === 'REJECTED'
                        ? '2026-03-31 18:00:00'
                        : null,
                }),
            ],
        })[0]

        assert.equal(payroll.confirmed_overtime_minutes, 0)
        assert.ok(hasWarning(payroll, 'OVERTIME_REVIEW'))
    }
})

test('requires review for attendance before the employee start date', () => {
    const payroll = calculate({
        employees: [employee({ start_date: '2026-03-02' })],
    })[0]

    assert.equal(payroll.regular_working_minutes, 60)
    assert.equal(payroll.gross_salary, '0.00')
    assert.ok(hasWarning(payroll, 'PRE_START_ATTENDANCE'))
    assert.ok(hasWarning(payroll, 'EXPERIENCE_DAYS_REVIEW'))
})
