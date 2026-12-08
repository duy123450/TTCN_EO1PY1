import pool from '../config/db.js'
import {
    parseUtcDateTime,
    parseVietnamLocalDateTime,
    toUtcMysqlDateTime,
} from '../utils/overtimeTime.js'

const DAY_MILLISECONDS = 24 * 60 * 60 * 1000

const warningMessages = {
    MISSING_CHECK_OUT: 'Thiếu giờ ra; bản ghi này chưa được tính vào tổng giờ công.',
    ATTENDANCE_UNCONFIRMED:
        'Bản ghi chấm công chưa được xác nhận; bản ghi này chưa được tính vào tổng giờ công.',
    ATTENDANCE_INTERVAL_INVALID:
        'Khoảng thời gian chấm công không hợp lệ; bản ghi này chưa được tính vào tổng giờ công.',
    ATTENDANCE_PERIOD_BOUNDARY:
        'Bản ghi chấm công vượt qua ranh giới kỳ lương nên không thể phân bổ chính xác; bản ghi này chưa được tính.',
    ATTENDANCE_OVERLAP:
        'Khoảng thời gian chấm công bị chồng lấn với bản ghi khác; các bản ghi chồng lấn chưa được tính để tránh cộng trùng.',
    CORRECTION_PENDING:
        'Bản ghi đang có yêu cầu điều chỉnh chờ duyệt; bản ghi này chưa được tính vào tổng giờ công.',
    WORKING_MINUTES_INVALID:
        'Số phút làm việc không hợp lệ; bản ghi này chưa được tính vào tổng giờ công.',
    WORKING_MINUTES_MISMATCH:
        'Số phút làm việc không khớp với giờ vào và giờ ra; bản ghi này cần được rà soát trước khi tính.',
    OVERTIME_NOT_APPROVED:
        'Thời gian làm thêm chưa được duyệt nên không được tính vào giờ làm thêm đã xác nhận.',
    OVERTIME_APPROVAL_INCOMPLETE:
        'Thiếu thông tin xác nhận của quản lý; thời gian làm thêm này chưa được tính.',
    OVERTIME_MINUTES_INVALID:
        'Số phút làm thêm đã xác nhận không hợp lệ; bản ghi này chưa được tính.',
    OVERTIME_INTERVAL_INVALID:
        'Khoảng thời gian làm thêm không hợp lệ; bản ghi này chưa được tính.',
    OVERTIME_PERIOD_BOUNDARY:
        'Không thể phân bổ chính xác thời gian làm thêm qua ranh giới kỳ lương; bản ghi này chưa được tính.',
    OVERTIME_OVERLAP:
        'Khoảng thời gian làm thêm bị chồng lấn với bản ghi đã duyệt khác; các bản ghi chồng lấn chưa được tính để tránh cộng trùng.',
}

const sendDatabaseError = (res, error) => {
    console.error('Failed to aggregate manager attendance hours:', error.message)
    return res.status(500).json({
        success: false,
        message: 'Không thể tổng hợp giờ công. Vui lòng thử lại.',
    })
}

const toUtcPeriod = (startDate, endDate) => {
    const localStart = parseVietnamLocalDateTime(`${startDate}T00:00:00`)
    const localEnd = parseVietnamLocalDateTime(`${endDate}T00:00:00`)
    if (!localStart || !localEnd) return null

    return {
        start: localStart,
        endExclusive: new Date(localEnd.getTime() + DAY_MILLISECONDS),
    }
}

const addWarning = (employee, code, details = {}) => {
    employee.warnings.push({
        code,
        message: warningMessages[code],
        ...details,
    })
}

const isValidWorkingMinutes = (value) =>
    Number.isSafeInteger(value) && value >= 0

const isValidConfirmedMinutes = (value) =>
    Number.isSafeInteger(value) && value > 0

const intervalsOverlap = (left, right) =>
    left.start < right.end && right.start < left.end

export const getAttendanceHoursSummary = async (req, res) => {
    const { start_date: startDate, end_date: endDate } = req.validated.query
    const period = toUtcPeriod(startDate, endDate)
    if (!period) {
        return res.status(400).json({
            success: false,
            message: 'Khoảng thời gian tổng hợp không hợp lệ.',
        })
    }

    const utcStart = toUtcMysqlDateTime(period.start)
    const utcEndExclusive = toUtcMysqlDateTime(period.endExclusive)

    try {
        const [employees] = await pool.execute(
            `SELECT e.employee_id, e.full_name
             FROM employees e
             INNER JOIN users u ON u.user_id = e.user_id
             WHERE u.role = 'EMPLOYEE'
             ORDER BY e.employee_id`,
        )
        const [attendanceRecords] = await pool.execute(
            `SELECT a.attendance_id, a.employee_id, a.check_in, a.check_out,
                    a.working_minutes, a.attendance_status,
                    EXISTS (
                        SELECT 1
                        FROM requests correction
                        WHERE correction.attendance_id = a.attendance_id
                          AND correction.request_type = 'ATTENDANCE_CORRECTION'
                          AND correction.status = 'PENDING'
                    ) AS has_pending_correction
             FROM attendance a
             INNER JOIN employees e ON e.employee_id = a.employee_id
             INNER JOIN users u ON u.user_id = e.user_id
             WHERE u.role = 'EMPLOYEE'
               AND a.check_in < ?
               AND (a.check_out IS NULL OR a.check_out > ?)
             ORDER BY a.employee_id, a.check_in, a.attendance_id`,
            [utcEndExclusive, utcStart],
        )
        const [overtimeRecords] = await pool.execute(
            `SELECT r.request_id, r.employee_id, r.start_time, r.end_time,
                    r.status, r.confirmed_minutes, r.reviewed_by, r.reviewed_at
             FROM requests r
             INNER JOIN employees e ON e.employee_id = r.employee_id
             INNER JOIN users u ON u.user_id = e.user_id
             WHERE u.role = 'EMPLOYEE'
               AND r.request_type = 'OVERTIME'
               AND r.start_time < ?
               AND r.end_time > ?
             ORDER BY r.employee_id, r.start_time, r.request_id`,
            [utcEndExclusive, utcStart],
        )

        const summaries = new Map(
            employees.map((employee) => [
                Number(employee.employee_id),
                {
                    employee_id: employee.employee_id,
                    full_name: employee.full_name,
                    regular_working_minutes: 0,
                    confirmed_overtime_minutes: 0,
                    attendance_record_count: 0,
                    confirmed_overtime_record_count: 0,
                    warnings: [],
                },
            ]),
        )
        const attendanceCandidates = new Map(
            [...summaries.keys()].map((employeeId) => [employeeId, []]),
        )

        for (const record of attendanceRecords) {
            const employee = summaries.get(Number(record.employee_id))
            if (!employee) continue
            employee.attendance_record_count += 1

            let countable = true
            if (record.check_out == null) {
                addWarning(employee, 'MISSING_CHECK_OUT', {
                    attendance_id: record.attendance_id,
                })
                countable = false
            }
            if (!['VALID', 'CORRECTED'].includes(record.attendance_status)) {
                addWarning(employee, 'ATTENDANCE_UNCONFIRMED', {
                    attendance_id: record.attendance_id,
                })
                countable = false
            }
            if (record.has_pending_correction) {
                addWarning(employee, 'CORRECTION_PENDING', {
                    attendance_id: record.attendance_id,
                })
                countable = false
            }
            if (!isValidWorkingMinutes(record.working_minutes)) {
                addWarning(employee, 'WORKING_MINUTES_INVALID', {
                    attendance_id: record.attendance_id,
                })
                countable = false
            }
            let start = null
            let end = null
            if (record.check_out != null) {
                start = parseUtcDateTime(record.check_in)
                end = parseUtcDateTime(record.check_out)
                if (!start || !end || end <= start) {
                    addWarning(employee, 'ATTENDANCE_INTERVAL_INVALID', {
                        attendance_id: record.attendance_id,
                    })
                    countable = false
                } else if (
                    isValidWorkingMinutes(record.working_minutes) &&
                    record.working_minutes !==
                        Math.floor((end.getTime() - start.getTime()) / 60000)
                ) {
                    addWarning(employee, 'WORKING_MINUTES_MISMATCH', {
                        attendance_id: record.attendance_id,
                    })
                    countable = false
                }
                if (
                    start &&
                    end &&
                    (start < period.start || end > period.endExclusive)
                ) {
                    addWarning(employee, 'ATTENDANCE_PERIOD_BOUNDARY', {
                        attendance_id: record.attendance_id,
                    })
                    countable = false
                }
            }
            if (countable) {
                attendanceCandidates.get(Number(record.employee_id)).push({
                    attendance_id: record.attendance_id,
                    start,
                    end,
                    minutes: record.working_minutes,
                    overlaps: false,
                })
            }
        }

        for (const [employeeId, candidates] of attendanceCandidates) {
            const employee = summaries.get(employeeId)
            for (let leftIndex = 0; leftIndex < candidates.length; leftIndex += 1) {
                for (
                    let rightIndex = leftIndex + 1;
                    rightIndex < candidates.length;
                    rightIndex += 1
                ) {
                    const left = candidates[leftIndex]
                    const right = candidates[rightIndex]
                    if (!intervalsOverlap(left, right)) continue
                    left.overlaps = true
                    right.overlaps = true
                }
            }

            for (const candidate of candidates) {
                if (candidate.overlaps) {
                    addWarning(employee, 'ATTENDANCE_OVERLAP', {
                        attendance_id: candidate.attendance_id,
                    })
                    continue
                }
                employee.regular_working_minutes += candidate.minutes
            }
        }

        const overtimeCandidates = new Map(
            [...summaries.keys()].map((employeeId) => [employeeId, []]),
        )
        for (const record of overtimeRecords) {
            const employee = summaries.get(Number(record.employee_id))
            if (!employee) continue

            if (record.status !== 'APPROVED') {
                addWarning(employee, 'OVERTIME_NOT_APPROVED', {
                    request_id: record.request_id,
                })
                continue
            }
            if (
                record.reviewed_by == null ||
                parseUtcDateTime(record.reviewed_at) == null
            ) {
                addWarning(employee, 'OVERTIME_APPROVAL_INCOMPLETE', {
                    request_id: record.request_id,
                })
                continue
            }
            if (!isValidConfirmedMinutes(record.confirmed_minutes)) {
                addWarning(employee, 'OVERTIME_MINUTES_INVALID', {
                    request_id: record.request_id,
                })
                continue
            }

            const start = parseUtcDateTime(record.start_time)
            const end = parseUtcDateTime(record.end_time)
            if (!start || !end || end <= start) {
                addWarning(employee, 'OVERTIME_INTERVAL_INVALID', {
                    request_id: record.request_id,
                })
                continue
            }
            const actualDurationMinutes =
                (end.getTime() - start.getTime()) / 60000
            if (record.confirmed_minutes > actualDurationMinutes) {
                addWarning(employee, 'OVERTIME_MINUTES_INVALID', {
                    request_id: record.request_id,
                })
                continue
            }

            const clippedStart = new Date(
                Math.max(start.getTime(), period.start.getTime()),
            )
            const clippedEnd = new Date(
                Math.min(end.getTime(), period.endExclusive.getTime()),
            )
            let minutes = record.confirmed_minutes
            if (
                clippedStart.getTime() !== start.getTime() ||
                clippedEnd.getTime() !== end.getTime()
            ) {
                if (
                    !Number.isInteger(actualDurationMinutes) ||
                    actualDurationMinutes !== record.confirmed_minutes
                ) {
                    addWarning(employee, 'OVERTIME_PERIOD_BOUNDARY', {
                        request_id: record.request_id,
                    })
                    continue
                }
                minutes = (clippedEnd.getTime() - clippedStart.getTime()) / 60000
            }

            overtimeCandidates.get(Number(record.employee_id)).push({
                request_id: record.request_id,
                start: clippedStart,
                end: clippedEnd,
                minutes,
                overlaps: false,
            })
        }

        for (const [employeeId, candidates] of overtimeCandidates) {
            const employee = summaries.get(employeeId)
            for (let leftIndex = 0; leftIndex < candidates.length; leftIndex += 1) {
                for (
                    let rightIndex = leftIndex + 1;
                    rightIndex < candidates.length;
                    rightIndex += 1
                ) {
                    const left = candidates[leftIndex]
                    const right = candidates[rightIndex]
                    if (!intervalsOverlap(left, right)) continue
                    left.overlaps = true
                    right.overlaps = true
                }
            }

            for (const candidate of candidates) {
                if (candidate.overlaps) {
                    addWarning(employee, 'OVERTIME_OVERLAP', {
                        request_id: candidate.request_id,
                    })
                    continue
                }
                employee.confirmed_overtime_minutes += candidate.minutes
                employee.confirmed_overtime_record_count += 1
            }
        }

        const employeeSummaries = [...summaries.values()]
        const summaryPeriod = { start_date: startDate, end_date: endDate }
        if (req.validated.query.aggregate === 'true') {
            return res.json({
                success: true,
                data: {
                    period: summaryPeriod,
                    regular_working_minutes: employeeSummaries.reduce(
                        (total, employee) =>
                            total + employee.regular_working_minutes,
                        0,
                    ),
                    confirmed_overtime_minutes: employeeSummaries.reduce(
                        (total, employee) =>
                            total + employee.confirmed_overtime_minutes,
                        0,
                    ),
                    attendance_record_count: employeeSummaries.reduce(
                        (total, employee) =>
                            total + employee.attendance_record_count,
                        0,
                    ),
                    confirmed_overtime_record_count: employeeSummaries.reduce(
                        (total, employee) =>
                            total + employee.confirmed_overtime_record_count,
                        0,
                    ),
                    warnings: employeeSummaries.flatMap((employee) =>
                        employee.warnings.map(({ code, message }) => ({
                            code,
                            message,
                        })),
                    ),
                },
            })
        }

        return res.json({
            success: true,
            data: {
                period: summaryPeriod,
                employees: employeeSummaries,
            },
        })
    } catch (error) {
        return sendDatabaseError(res, error)
    }
}
