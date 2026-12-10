import {
    parseUtcDateTime,
    parseVietnamLocalDateTime,
    toUtcMysqlDateTime,
    toVietnamLocalMysqlDateTime,
} from '../utils/overtimeTime.js'
import { allocateConfirmedOvertimeMinutes } from '../utils/overtimeAllocation.js'

const DAY_MILLISECONDS = 24 * 60 * 60 * 1000
const MAX_DATABASE_CENTS = 999999999999n

const warningMessages = {
    ATTENDANCE_MISSING:
        'Không tìm thấy bản ghi chấm công trong kỳ; cần xác nhận giờ công trước khi chốt.',
    ATTENDANCE_INCOMPLETE:
        'Có bản ghi chấm công thiếu hoặc chưa hợp lệ; các bản ghi này không được tính.',
    ATTENDANCE_OVERLAP:
        'Có bản ghi chấm công chồng lấn; các bản ghi chồng lấn không được tính.',
    ATTENDANCE_BOUNDARY:
        'Có bản ghi chấm công vượt ranh giới kỳ lương; cần rà soát trước khi chốt.',
    ATTENDANCE_DATE_ALLOCATION:
        'Không thể xác định chắc chắn ngày làm việc của một bản ghi; tiền lương của bản ghi đó chưa được tính.',
    WORKING_MINUTES_MISMATCH:
        'Số phút công đã lưu không khớp thời gian vào/ra; bản ghi không được tính.',
    CORRECTION_PENDING:
        'Có bản ghi đang chờ duyệt điều chỉnh chấm công; bản ghi không được tính.',
    OVERTIME_REVIEW:
        'Có yêu cầu tăng ca chưa được xác nhận đầy đủ; thời lượng này không được tính là tăng ca đã duyệt.',
    OVERTIME_OVERLAP:
        'Có yêu cầu tăng ca đã duyệt bị chồng lấn; các yêu cầu chồng lấn không được tính.',
    OVERTIME_PAY_POLICY:
        'Số phút tăng ca đã duyệt chỉ được hiển thị; công thức tiền tăng ca chưa được xác nhận nên không tự động tính tiền.',
    SALARY_CONFIG_MISSING:
        'Không có đúng một cấu hình lương hiệu lực cho ngày làm việc; tiền lương của ngày này chưa được tính.',
    PROBATION_STATUS_REVIEW:
        'Trạng thái thử việc không khớp với tháng đầu tính từ ngày bắt đầu; mức lương của ngày này cần được quản lý rà soát.',
    EXPERIENCE_DAYS_REVIEW:
        'Ba ngày trải nghiệm không có dữ liệu riêng; nếu áp dụng, quản lý cần xác nhận và nhập khoản điều chỉnh thủ công.',
    PRE_START_ATTENDANCE:
        'Có giờ công trước ngày bắt đầu làm việc; khoản này chưa được tự động tính vào lương.',
    EMPLOYMENT_END_DATE_UNKNOWN:
        'Nhân viên đã nghỉ nhưng hệ thống không lưu ngày nghỉ; cần xác nhận kỳ làm việc.',
    POLICY_REVIEW:
        'Thưởng trách nhiệm, KPI, ngày lễ, tăng ca, tháng 13 và khoản phạt/khấu trừ chưa được tự động tính; cần quản lý xác nhận.',
    CALCULATION_AMOUNT_LIMIT:
        'Khoản lương vượt giới hạn lưu trữ; cần quản lý rà soát thủ công.',
}

const addWarning = (employee, code, details = {}) => {
    if (
        employee.warnings.some(
            (warning) =>
                warning.code === code &&
                warning.attendance_id === details.attendance_id &&
                warning.request_id === details.request_id &&
                warning.work_date === details.work_date,
        )
    ) {
        return
    }
    employee.warnings.push({
        code,
        message: warningMessages[code],
        ...details,
    })
}

const isValidMinutes = (value) => Number.isSafeInteger(value) && value >= 0

const isTruthyDatabaseFlag = (value) =>
    value === true || Number(value) === 1

const intervalsOverlap = (left, right) =>
    left.start < right.end && right.start < left.end

const parseDateParts = (value) => {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return null
    }
    const [year, month, day] = value.split('-').map(Number)
    const date = new Date(Date.UTC(year, month - 1, day))
    if (
        date.getUTCFullYear() !== year ||
        date.getUTCMonth() !== month - 1 ||
        date.getUTCDate() !== day
    ) {
        return null
    }
    return { year, month, day }
}

const nextMonthDate = (value) => {
    const parts = parseDateParts(value)
    if (!parts) return null
    const year = parts.month === 12 ? parts.year + 1 : parts.year
    const month = parts.month === 12 ? 1 : parts.month + 1
    const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate()
    const day = Math.min(parts.day, lastDay)
    return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

const toCents = (value) => {
    const text = typeof value === 'number' ? value.toFixed(2) : String(value)
    const match = text.match(/^(\d+)(?:\.(\d{1,2}))?$/)
    if (!match) return null
    return BigInt(match[1]) * 100n + BigInt((match[2] ?? '').padEnd(2, '0'))
}

const fromCents = (cents) => {
    const whole = cents / 100n
    const fraction = String(cents % 100n).padStart(2, '0')
    return `${whole}.${fraction}`
}

const roundedHourlyAmountCents = (hourlyRateCents, minutes) =>
    (hourlyRateCents * BigInt(minutes) + 30n) / 60n

const getMatchingConfig = (configs, employeeType, workDate) => {
    const matches = configs.filter(
        (config) =>
            config.employee_type === employeeType &&
            config.effective_from <= workDate &&
            (config.effective_to == null || config.effective_to >= workDate),
    )
    return matches.length === 1 ? matches[0] : null
}

const getPeriodBounds = ({ start_date: startDate, end_date: endDate }) => {
    const start = parseVietnamLocalDateTime(`${startDate}T00:00:00`)
    const afterEnd = new Date(
        parseVietnamLocalDateTime(`${endDate}T00:00:00`).getTime() +
            DAY_MILLISECONDS,
    )
    return {
        start,
        endExclusive: afterEnd,
        startUtc: toUtcMysqlDateTime(start),
        endExclusiveUtc: toUtcMysqlDateTime(afterEnd),
    }
}

const createEmployeeResult = (employee) => ({
    employee_id: Number(employee.employee_id),
    employee_name: employee.full_name,
    employee_type: employee.employee_type,
    start_date: employee.start_date,
    employment_status: employee.employment_status,
    probation_status: employee.probation_status,
    attendance_record_count: 0,
    regular_working_minutes: 0,
    confirmed_overtime_minutes: 0,
    calculation_snapshot: {
        employee_type: employee.employee_type,
        rate_items: [],
    },
    details: [],
    warnings: [],
})

const addCalculatedRateItem = (employee, record, salaryConfigs) => {
    const workDate = record.work_date
    const startDate = employee.start_date
    const probationEnd = nextMonthDate(startDate)

    if (!parseDateParts(workDate) || !parseDateParts(startDate)) {
        addWarning(employee, 'SALARY_CONFIG_MISSING')
        return
    }
    if (workDate < startDate) {
        addWarning(employee, 'PRE_START_ATTENDANCE', {
            attendance_id: record.attendance_id,
            work_date: workDate,
        })
        addWarning(employee, 'EXPERIENCE_DAYS_REVIEW')
        return
    }

    const isProbation = workDate < probationEnd
    if (isProbation && employee.probation_status === 'FAILED') {
        addWarning(employee, 'PROBATION_STATUS_REVIEW', {
            attendance_id: record.attendance_id,
            work_date: workDate,
        })
        return
    }
    if (
        isProbation &&
        employee.probation_status === 'NOT_STARTED'
    ) {
        addWarning(employee, 'PROBATION_STATUS_REVIEW', {
            attendance_id: record.attendance_id,
            work_date: workDate,
        })
        return
    }
    if (
        !isProbation &&
        ['IN_PROGRESS', 'NOT_STARTED', 'FAILED'].includes(
            employee.probation_status,
        )
    ) {
        addWarning(employee, 'PROBATION_STATUS_REVIEW', {
            attendance_id: record.attendance_id,
            work_date: workDate,
        })
        return
    }

    if (isProbation) addWarning(employee, 'EXPERIENCE_DAYS_REVIEW')

    const config = getMatchingConfig(
        salaryConfigs,
        employee.employee_type,
        workDate,
    )
    if (!config) {
        addWarning(employee, 'SALARY_CONFIG_MISSING', {
            attendance_id: record.attendance_id,
            work_date: workDate,
        })
        return
    }

    const rate = isProbation
        ? config.probation_hourly_rate
        : config.hourly_rate
    const rateCents = toCents(rate)
    if (rateCents == null) {
        addWarning(employee, 'SALARY_CONFIG_MISSING', {
            attendance_id: record.attendance_id,
            work_date: workDate,
        })
        return
    }

    const rateType = isProbation ? 'PROBATION' : 'REGULAR'
    const key = `${config.config_id}:${rateType}`
    let item = employee.calculation_snapshot.rate_items.find(
        (entry) => entry.key === key,
    )
    if (!item) {
        item = {
            key,
            config_id: Number(config.config_id),
            rate_type: rateType,
            hourly_rate: Number(rate),
            effective_from: config.effective_from,
            effective_to: config.effective_to,
            minutes: 0,
        }
        employee.calculation_snapshot.rate_items.push(item)
    }
    item.minutes += record.working_minutes
}

export const createPayrollPeriod = (month) => {
    const match = typeof month === 'string'
        ? month.match(/^(\d{4})-(0[1-9]|1[0-2])$/)
        : null
    if (!match) return null
    const year = Number(match[1])
    const monthNumber = Number(match[2])
    if (year < 1000 || year > 9998) return null

    const startDate = `${month}-01`
    const nextMonthYear = monthNumber === 12 ? year + 1 : year
    const nextMonth = monthNumber === 12 ? 1 : monthNumber + 1
    const nextStartDate = `${String(nextMonthYear).padStart(4, '0')}-${String(nextMonth).padStart(2, '0')}-01`
    const endDate = new Date(Date.UTC(nextMonthYear, nextMonth - 1, 0))
        .toISOString()
        .slice(0, 10)
    const nextMonthText = `${String(nextMonthYear).padStart(4, '0')}-${String(nextMonth).padStart(2, '0')}`
    const payday = `${nextMonthText}-05`
    const vietnamMonth = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Ho_Chi_Minh',
        year: 'numeric',
        month: '2-digit',
    }).formatToParts(new Date())
    const currentParts = Object.fromEntries(
        vietnamMonth.map((part) => [part.type, part.value]),
    )
    const currentMonth = `${currentParts.year}-${currentParts.month}`

    if (month >= currentMonth) return null
    return { month, start_date: startDate, end_date: endDate, payday, next_start_date: nextStartDate }
}

export const calculatePayrollDrafts = ({
    employees,
    attendanceRecords,
    overtimeRecords,
    salaryConfigs,
    period,
}) => {
    const periodBounds = getPeriodBounds(period)
    const results = new Map(
        employees.map((employee) => [
            Number(employee.employee_id),
            createEmployeeResult(employee),
        ]),
    )
    const attendanceByEmployee = new Map(
        [...results.keys()].map((employeeId) => [employeeId, []]),
    )

    for (const record of attendanceRecords) {
        const employee = results.get(Number(record.employee_id))
        if (!employee) continue
        employee.attendance_record_count += 1

        let valid = true
        if (record.check_out == null) {
            addWarning(employee, 'ATTENDANCE_INCOMPLETE', {
                attendance_id: record.attendance_id,
            })
            valid = false
        }
        if (!['VALID', 'CORRECTED'].includes(record.attendance_status)) {
            addWarning(employee, 'ATTENDANCE_INCOMPLETE', {
                attendance_id: record.attendance_id,
            })
            valid = false
        }
        if (isTruthyDatabaseFlag(record.has_pending_correction)) {
            addWarning(employee, 'CORRECTION_PENDING', {
                attendance_id: record.attendance_id,
            })
            valid = false
        }
        if (!isValidMinutes(record.working_minutes)) {
            addWarning(employee, 'ATTENDANCE_INCOMPLETE', {
                attendance_id: record.attendance_id,
            })
            valid = false
        }

        const start = parseUtcDateTime(record.check_in)
        const end =
            record.check_out == null ? null : parseUtcDateTime(record.check_out)
        if (!start || (record.check_out != null && (!end || end <= start))) {
            addWarning(employee, 'ATTENDANCE_INCOMPLETE', {
                attendance_id: record.attendance_id,
            })
            valid = false
        } else if (
            end &&
            isValidMinutes(record.working_minutes) &&
            record.working_minutes !==
                Math.floor((end.getTime() - start.getTime()) / 60000)
        ) {
            addWarning(employee, 'WORKING_MINUTES_MISMATCH', {
                attendance_id: record.attendance_id,
            })
            valid = false
        }
        if (
            start &&
            end &&
            (start < periodBounds.start || end > periodBounds.endExclusive)
        ) {
            addWarning(employee, 'ATTENDANCE_BOUNDARY', {
                attendance_id: record.attendance_id,
            })
            valid = false
        }

        if (valid) {
            const startLocal = toVietnamLocalMysqlDateTime(start)
            const endLocal = toVietnamLocalMysqlDateTime(end)
            const workDate = record.work_date
            const allocatable =
                typeof workDate === 'string' &&
                startLocal.slice(0, 10) === workDate &&
                endLocal.slice(0, 10) === workDate &&
                workDate >= period.start_date &&
                workDate <= period.end_date
            if (!allocatable) {
                addWarning(employee, 'ATTENDANCE_DATE_ALLOCATION', {
                    attendance_id: record.attendance_id,
                })
            }
            attendanceByEmployee.get(Number(record.employee_id)).push({
                attendance_id: record.attendance_id,
                start,
                end,
                working_minutes: record.working_minutes,
                work_date: workDate,
                allocatable,
                overlaps: false,
            })
        }
    }

    for (const [employeeId, records] of attendanceByEmployee) {
        const employee = results.get(employeeId)
        if (employee.attendance_record_count === 0) {
            addWarning(employee, 'ATTENDANCE_MISSING')
        }
        for (let leftIndex = 0; leftIndex < records.length; leftIndex += 1) {
            for (
                let rightIndex = leftIndex + 1;
                rightIndex < records.length;
                rightIndex += 1
            ) {
                if (!intervalsOverlap(records[leftIndex], records[rightIndex])) {
                    continue
                }
                records[leftIndex].overlaps = true
                records[rightIndex].overlaps = true
            }
        }
        for (const record of records) {
            if (record.overlaps) {
                addWarning(employee, 'ATTENDANCE_OVERLAP', {
                    attendance_id: record.attendance_id,
                })
                continue
            }
            employee.regular_working_minutes += record.working_minutes
            if (record.allocatable) {
                addCalculatedRateItem(
                    employee,
                    record,
                    salaryConfigs,
                )
            }
        }
    }

    const overtimeByEmployee = new Map(
        [...results.keys()].map((employeeId) => [employeeId, []]),
    )
    for (const record of overtimeRecords) {
        const employee = results.get(Number(record.employee_id))
        if (!employee) continue
        if (record.status !== 'APPROVED') {
            addWarning(employee, 'OVERTIME_REVIEW', {
                request_id: record.request_id,
            })
            continue
        }
        const start = parseUtcDateTime(record.start_time)
        const end = parseUtcDateTime(record.end_time)
        const minutes = record.confirmed_minutes
        if (
            record.reviewed_by == null ||
            !parseUtcDateTime(record.reviewed_at) ||
            !Number.isSafeInteger(minutes) ||
            minutes <= 0 ||
            !start ||
            !end ||
            end <= start ||
            minutes > (end.getTime() - start.getTime()) / 60000
        ) {
            addWarning(employee, 'OVERTIME_REVIEW', {
                request_id: record.request_id,
            })
            continue
        }
        const allocatedMinutes = allocateConfirmedOvertimeMinutes({
            start,
            end,
            confirmedMinutes: minutes,
            periodStart: periodBounds.start,
            periodEndExclusive: periodBounds.endExclusive,
        })
        if (allocatedMinutes === 0) continue
        const clippedStart = new Date(
            Math.max(start.getTime(), periodBounds.start.getTime()),
        )
        const clippedEnd = new Date(
            Math.min(end.getTime(), periodBounds.endExclusive.getTime()),
        )
        overtimeByEmployee.get(Number(record.employee_id)).push({
            request_id: record.request_id,
            start: clippedStart,
            end: clippedEnd,
            minutes: allocatedMinutes,
            overlaps: false,
        })
    }
    for (const [employeeId, records] of overtimeByEmployee) {
        const employee = results.get(employeeId)
        for (let leftIndex = 0; leftIndex < records.length; leftIndex += 1) {
            for (
                let rightIndex = leftIndex + 1;
                rightIndex < records.length;
                rightIndex += 1
            ) {
                if (!intervalsOverlap(records[leftIndex], records[rightIndex])) {
                    continue
                }
                records[leftIndex].overlaps = true
                records[rightIndex].overlaps = true
            }
        }
        for (const record of records) {
            if (record.overlaps) {
                addWarning(employee, 'OVERTIME_OVERLAP', {
                    request_id: record.request_id,
                })
                continue
            }
            employee.confirmed_overtime_minutes += record.minutes
        }
        addWarning(employee, 'OVERTIME_PAY_POLICY')
    }

    for (const employee of results.values()) {
        if (employee.employment_status === 'RESIGNED') {
            addWarning(employee, 'EMPLOYMENT_END_DATE_UNKNOWN')
        }
        addWarning(employee, 'POLICY_REVIEW')
        for (const rateItem of employee.calculation_snapshot.rate_items) {
            const rateCents = toCents(rateItem.hourly_rate)
            const amountCents =
                rateCents == null
                    ? null
                    : roundedHourlyAmountCents(rateCents, rateItem.minutes)
            if (amountCents == null || amountCents > MAX_DATABASE_CENTS) {
                addWarning(employee, 'CALCULATION_AMOUNT_LIMIT')
                continue
            }
            const amount = fromCents(amountCents)
            const effectiveTo = rateItem.effective_to ?? 'không thời hạn'
            employee.details.push({
                item_name:
                    rateItem.rate_type === 'PROBATION'
                        ? 'Lương giờ thử việc'
                        : 'Lương giờ thường',
                item_type: 'INCOME',
                amount,
                description:
                    `${rateItem.minutes} phút × ${rateItem.hourly_rate} ₫/giờ ÷ 60; ` +
                    `cấu hình #${rateItem.config_id} (${rateItem.effective_from}–${effectiveTo}).`,
                source_type: 'CALCULATED',
            })
            rateItem.amount = amount
            delete rateItem.key
        }
        employee.calculation_snapshot.period = {
            start_date: period.start_date,
            end_date: period.end_date,
        }
        employee.calculation_snapshot.rate_items =
            employee.calculation_snapshot.rate_items.filter(
                (item) => item.amount != null,
            )
        employee.gross_salary_cents = employee.details.reduce(
            (total, detail) => total + (toCents(detail.amount) ?? 0n),
            0n,
        )
        if (employee.gross_salary_cents > MAX_DATABASE_CENTS) {
            employee.details = []
            employee.calculation_snapshot.rate_items = []
            employee.gross_salary_cents = 0n
            addWarning(employee, 'CALCULATION_AMOUNT_LIMIT')
        }
        employee.total_deductions_cents = 0n
        employee.net_salary_cents = employee.gross_salary_cents
        employee.gross_salary = fromCents(employee.gross_salary_cents)
        employee.total_deductions = '0.00'
        employee.net_salary = fromCents(employee.net_salary_cents)
        delete employee.gross_salary_cents
        delete employee.total_deductions_cents
        delete employee.net_salary_cents
        delete employee.employment_status
        delete employee.probation_status
        delete employee.start_date
    }

    return [...results.values()]
}

export const getPayrollAttendanceQueryPeriod = (period) =>
    getPeriodBounds(period)

export const payrollAmountFromCents = fromCents
export const payrollAmountToCents = toCents
