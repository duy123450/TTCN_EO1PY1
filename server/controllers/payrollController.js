import pool from '../config/db.js'
import {
    calculatePayrollDrafts,
    createPayrollPeriod,
    getPayrollAttendanceQueryPeriod,
    payrollAmountFromCents,
    payrollAmountToCents,
} from '../services/payrollCalculation.js'

const payrollLockName = 'crane_tea_payroll_write'
const MAX_DATABASE_CENTS = 999999999999n
const payrollHistoryActions = [
    'PAYROLL_ADJUSTMENTS_UPDATED',
    'PAYROLL_FINALIZED',
]

const sendDatabaseError = (res, message, error) => {
    console.error(`${message}:`, error.message)
    return res.status(500).json({
        success: false,
        message: 'Không thể xử lý bảng lương. Vui lòng thử lại.',
    })
}

const parseJson = (value, fallback) => {
    if (value == null) return fallback
    if (typeof value !== 'string') return value
    try {
        return JSON.parse(value)
    } catch (error) {
        console.error('Failed to parse stored payroll JSON:', error.message)
        return fallback
    }
}

const acquireWriteLock = async (connection) => {
    const [rows] = await connection.execute(
        'SELECT GET_LOCK(?, 10) AS acquired',
        [payrollLockName],
    )
    return Number(rows[0]?.acquired) === 1
}

const releaseWriteLock = async (connection) => {
    const [rows] = await connection.execute(
        'SELECT RELEASE_LOCK(?) AS released',
        [payrollLockName],
    )
    if (Number(rows[0]?.released) !== 1) {
        throw new Error('Payroll write lock was not released')
    }
}

const rollback = async (connection) => {
    try {
        await connection.rollback()
        return true
    } catch (error) {
        console.error(
            'Payroll transaction rollback failed; discarding connection:',
            error.message,
        )
        connection.destroy()
        return false
    }
}

const insertActivityLog = async (
    connection,
    { userId, action, payrollId, oldValue, newValue },
) => {
    await connection.execute(
        `INSERT INTO ACTIVITY_LOGS
            (user_id, action, entity_type, entity_id, old_value, new_value)
         VALUES (?, ?, 'PAYROLL', ?, ?, ?)`,
        [
            userId,
            action,
            payrollId,
            oldValue == null ? null : JSON.stringify(oldValue),
            JSON.stringify(newValue),
        ],
    )
}

const sumCents = (details, predicate) =>
    details.reduce((total, detail) => {
        if (!predicate(detail)) return total
        const cents = payrollAmountToCents(detail.amount)
        return cents == null ? total : total + cents
    }, 0n)

const serializeDetail = (detail) => ({
    detail_id: detail.detail_id == null ? null : Number(detail.detail_id),
    item_name: detail.item_name,
    item_type: detail.item_type,
    amount: Number(detail.amount),
    description: detail.description,
    source_type: detail.source_type ?? 'LEGACY_UNKNOWN',
})

const serializePayroll = (payroll, details = []) => ({
    payroll_id: Number(payroll.payroll_id),
    employee_id: Number(payroll.employee_id),
    employee_name:
        payroll.employee_name_snapshot ?? payroll.employee_name ?? 'Nhân viên',
    employee_type:
        payroll.employee_type_snapshot ?? payroll.employee_type ?? null,
    period_start: payroll.period_start,
    period_end: payroll.period_end,
    total_working_minutes: Number(payroll.total_working_minutes),
    total_overtime_minutes: Number(payroll.total_overtime_minutes),
    gross_salary: Number(payroll.gross_salary),
    total_deductions: Number(payroll.total_deductions),
    net_salary: Number(payroll.net_salary),
    payment_status: payroll.payment_status,
    finalized_by:
        payroll.finalized_by == null ? null : Number(payroll.finalized_by),
    finalized_at: payroll.finalized_at,
    calculation_snapshot: parseJson(payroll.calculation_snapshot, null),
    review_warnings: parseJson(payroll.review_warnings, []),
    details: details.map(serializeDetail),
})

const fetchPayrolls = async (executor, period) => {
    const [payrolls] = await executor.execute(
        `SELECT p.payroll_id, p.employee_id,
                p.employee_name_snapshot, p.employee_type_snapshot,
                e.full_name AS employee_name, e.employee_type,
                DATE_FORMAT(p.period_start, '%Y-%m-%d') AS period_start,
                DATE_FORMAT(p.period_end, '%Y-%m-%d') AS period_end,
                p.total_working_minutes, p.total_overtime_minutes,
                p.gross_salary, p.total_deductions, p.net_salary,
                p.payment_status, p.finalized_by,
                DATE_FORMAT(p.finalized_at, '%Y-%m-%d %H:%i:%s') AS finalized_at,
                p.calculation_snapshot, p.review_warnings
         FROM PAYROLLS p
         INNER JOIN EMPLOYEES e ON e.employee_id = p.employee_id
         WHERE p.period_start = ? AND p.period_end = ?
         ORDER BY p.employee_id`,
        [period.start_date, period.end_date],
    )
    if (payrolls.length === 0) return []

    const placeholders = payrolls.map(() => '?').join(', ')
    const [details] = await executor.execute(
        `SELECT detail_id, payroll_id, item_name, item_type, amount,
                description, source_type
         FROM PAYROLL_DETAILS
         WHERE payroll_id IN (${placeholders})
         ORDER BY detail_id`,
        payrolls.map((payroll) => payroll.payroll_id),
    )
    const detailsByPayroll = new Map(
        payrolls.map((payroll) => [Number(payroll.payroll_id), []]),
    )
    for (const detail of details) {
        detailsByPayroll
            .get(Number(detail.payroll_id))
            ?.push(serializeDetail(detail))
    }
    return payrolls.map((payroll) =>
        serializePayroll(
            payroll,
            detailsByPayroll.get(Number(payroll.payroll_id)) ?? [],
        ),
    )
}

const getPayrolls = async (req, res) => {
    const period = createPayrollPeriod(req.validated.query.month)
    if (!period) {
        return res.status(400).json({
            success: false,
            message: 'Chỉ có thể xem kỳ lương của tháng đã kết thúc.',
        })
    }
    try {
        const payrolls = await fetchPayrolls(pool, period)
        if (payrolls.length === 0) {
            return res.json({ success: true, data: null })
        }
        return res.json({
            success: true,
            data: {
                month: period.month,
                period_start: period.start_date,
                period_end: period.end_date,
                payday: period.payday,
                payment_status: payrolls.every(
                    (payroll) => payroll.payment_status === payrolls[0].payment_status,
                )
                    ? payrolls[0].payment_status
                    : 'MIXED',
                payrolls,
            },
        })
    } catch (error) {
        return sendDatabaseError(res, 'Failed to retrieve payrolls', error)
    }
}

const getPayrollHistory = async (req, res) => {
    const payrollId = req.validated.params.id
    try {
        const [payrolls] = await pool.execute(
            `SELECT p.payroll_id,
                    DATE_FORMAT(p.period_start, '%Y-%m-%d') AS period_start,
                    DATE_FORMAT(p.period_end, '%Y-%m-%d') AS period_end
             FROM PAYROLLS p
             WHERE p.payroll_id = ?
             LIMIT 1`,
            [payrollId],
        )
        const payroll = payrolls[0]
        if (!payroll) {
            return res.status(404).json({
                success: false,
                message: 'Không tìm thấy bảng lương.',
            })
        }

        const [records] = await pool.execute(
            `SELECT l.log_id, l.entity_id AS payroll_id, l.action,
                    l.old_value, l.new_value,
                    DATE_FORMAT(l.created_at, '%Y-%m-%d %H:%i:%s') AS created_at,
                    l.user_id AS actor_user_id, u.username AS actor_username
             FROM ACTIVITY_LOGS l
             LEFT JOIN USERS u ON u.user_id = l.user_id
             WHERE l.entity_type = 'PAYROLL'
               AND l.entity_id = ?
               AND l.action IN (?, ?)
             ORDER BY l.created_at ASC, l.log_id ASC`,
            [payrollId, ...payrollHistoryActions],
        )

        return res.json({
            success: true,
            data: {
                payroll_id: Number(payroll.payroll_id),
                period_start: payroll.period_start,
                period_end: payroll.period_end,
                history: records.map((record) => ({
                    log_id: Number(record.log_id),
                    payroll_id: Number(record.payroll_id),
                    action: record.action,
                    old_value: parseJson(record.old_value, null),
                    new_value: parseJson(record.new_value, null),
                    created_at: record.created_at,
                    actor: {
                        user_id: Number(record.actor_user_id),
                        username: record.actor_username,
                    },
                })),
            },
        })
    } catch (error) {
        return sendDatabaseError(res, 'Failed to retrieve payroll history', error)
    }
}

const getPersonalPayslips = async (req, res) => {
    const { month } = req.validated.query
    const period = month ? createPayrollPeriod(month) : null
    if (month && !period) {
        return res.status(400).json({
            success: false,
            message: 'Chỉ có thể xem kỳ lương của tháng đã kết thúc.',
        })
    }

    try {
        if (!period) {
            const [periods] = await pool.execute(
                `SELECT DATE_FORMAT(p.period_start, '%Y-%m') AS month,
                        DATE_FORMAT(p.period_start, '%Y-%m-%d') AS period_start,
                        DATE_FORMAT(p.period_end, '%Y-%m-%d') AS period_end,
                        p.payment_status,
                        DATE_FORMAT(p.finalized_at, '%Y-%m-%d %H:%i:%s') AS finalized_at
                 FROM PAYROLLS p
                 INNER JOIN EMPLOYEES e ON e.employee_id = p.employee_id
                 WHERE e.user_id = ?
                   AND p.payment_status IN ('FINALIZED', 'PAID')
                 ORDER BY p.period_start DESC`,
                [req.user.user_id],
            )
            return res.json({
                success: true,
                data: {
                    periods,
                },
            })
        }

        const [payrolls] = await pool.execute(
            `SELECT p.payroll_id,
                    COALESCE(p.employee_name_snapshot, e.full_name) AS employee_name,
                    COALESCE(p.employee_type_snapshot, e.employee_type) AS employee_type,
                    DATE_FORMAT(p.period_start, '%Y-%m-%d') AS period_start,
                    DATE_FORMAT(p.period_end, '%Y-%m-%d') AS period_end,
                    p.total_working_minutes, p.total_overtime_minutes,
                    p.gross_salary, p.total_deductions, p.net_salary,
                    p.payment_status,
                    DATE_FORMAT(p.finalized_at, '%Y-%m-%d %H:%i:%s') AS finalized_at
             FROM PAYROLLS p
             INNER JOIN EMPLOYEES e ON e.employee_id = p.employee_id
             WHERE e.user_id = ?
               AND p.period_start = ?
               AND p.period_end = ?
               AND p.payment_status IN ('FINALIZED', 'PAID')
             LIMIT 1`,
            [req.user.user_id, period.start_date, period.end_date],
        )
        const payroll = payrolls[0]
        if (!payroll) {
            return res.status(404).json({
                success: false,
                message: 'Không tìm thấy phiếu lương đã chốt cho kỳ này.',
            })
        }

        const [details] = await pool.execute(
            `SELECT item_name, item_type, amount, description
             FROM PAYROLL_DETAILS
             WHERE payroll_id = ?
             ORDER BY detail_id`,
            [payroll.payroll_id],
        )
        return res.json({
            success: true,
            data: {
                payslip: {
                    employee_name: payroll.employee_name,
                    employee_type: payroll.employee_type,
                    period_start: payroll.period_start,
                    period_end: payroll.period_end,
                    total_working_minutes: Number(payroll.total_working_minutes),
                    total_overtime_minutes: Number(payroll.total_overtime_minutes),
                    gross_salary: Number(payroll.gross_salary),
                    total_deductions: Number(payroll.total_deductions),
                    net_salary: Number(payroll.net_salary),
                    payment_status: payroll.payment_status,
                    finalized_at: payroll.finalized_at,
                    details: details.map((detail) => ({
                        item_name: detail.item_name,
                        item_type: detail.item_type,
                        amount: Number(detail.amount),
                        description: detail.description,
                    })),
                },
            },
        })
    } catch (error) {
        return sendDatabaseError(res, 'Failed to retrieve personal payslip', error)
    }
}

const createPayrollDrafts = async (req, res) => {
    const period = createPayrollPeriod(req.validated.body.month)
    if (!period) {
        return res.status(400).json({
            success: false,
            message: 'Chỉ có thể tạo bảng lương cho tháng đã kết thúc.',
        })
    }

    let connection
    let lockAcquired = false
    let transactionStarted = false
    try {
        connection = await pool.getConnection()
        lockAcquired = await acquireWriteLock(connection)
        if (!lockAcquired) {
            return res.status(503).json({
                success: false,
                message: 'Bảng lương đang được cập nhật. Vui lòng thử lại.',
            })
        }
        await connection.beginTransaction()
        transactionStarted = true

        const [existing] = await connection.execute(
            `SELECT payroll_id, payment_status
             FROM PAYROLLS
             WHERE period_start = ? AND period_end = ?
             FOR UPDATE`,
            [period.start_date, period.end_date],
        )
        if (existing.length > 0) {
            if (!(await rollback(connection))) lockAcquired = false
            transactionStarted = false
            return res.status(409).json({
                success: false,
                message: 'Bảng lương cho kỳ này đã tồn tại; hãy tải lại để tiếp tục rà soát.',
            })
        }

        const [employees] = await connection.execute(
            `SELECT e.employee_id, e.full_name, e.employee_type,
                    DATE_FORMAT(e.start_date, '%Y-%m-%d') AS start_date,
                    e.employment_status, e.probation_status
             FROM EMPLOYEES e
             INNER JOIN USERS u ON u.user_id = e.user_id
             WHERE u.role = 'EMPLOYEE' AND e.start_date <= ?
             ORDER BY e.employee_id`,
            [period.end_date],
        )
        if (employees.length === 0) {
            if (!(await rollback(connection))) lockAcquired = false
            transactionStarted = false
            return res.status(422).json({
                success: false,
                message: 'Không có hồ sơ nhân viên đủ điều kiện trong kỳ này.',
            })
        }

        const [salaryConfigs] = await connection.execute(
            `SELECT config_id, employee_type, hourly_rate,
                    probation_hourly_rate,
                    DATE_FORMAT(effective_from, '%Y-%m-%d') AS effective_from,
                    DATE_FORMAT(effective_to, '%Y-%m-%d') AS effective_to
             FROM SALARY_CONFIGS
             ORDER BY employee_type, effective_from
             FOR UPDATE`,
        )
        const bounds = getPayrollAttendanceQueryPeriod(period)
        const [attendanceRecords] = await connection.execute(
            `SELECT a.attendance_id, a.employee_id, a.check_in, a.check_out,
                    a.working_minutes, a.attendance_status,
                    DATE_FORMAT(s.work_date, '%Y-%m-%d') AS work_date,
                    EXISTS (
                        SELECT 1
                        FROM REQUESTS correction
                        WHERE correction.attendance_id = a.attendance_id
                          AND correction.request_type = 'ATTENDANCE_CORRECTION'
                          AND correction.status = 'PENDING'
                    ) AS has_pending_correction
             FROM ATTENDANCE a
             INNER JOIN EMPLOYEES e ON e.employee_id = a.employee_id
             INNER JOIN USERS u ON u.user_id = e.user_id
             INNER JOIN SHIFTS s ON s.shift_id = a.shift_id
             WHERE u.role = 'EMPLOYEE'
               AND (
                    (a.check_in IS NULL AND s.work_date BETWEEN ? AND ?)
                    OR (
                        a.check_in < ?
                        AND (a.check_out IS NULL OR a.check_out > ?)
                    )
               )
             ORDER BY a.employee_id, a.check_in, a.attendance_id`,
            [
                period.start_date,
                period.end_date,
                bounds.endExclusiveUtc,
                bounds.startUtc,
            ],
        )
        const [overtimeRecords] = await connection.execute(
            `SELECT r.request_id, r.employee_id, r.start_time, r.end_time,
                    r.status, r.confirmed_minutes, r.reviewed_by, r.reviewed_at
             FROM REQUESTS r
             INNER JOIN EMPLOYEES e ON e.employee_id = r.employee_id
             INNER JOIN USERS u ON u.user_id = e.user_id
             WHERE u.role = 'EMPLOYEE'
               AND r.request_type = 'OVERTIME'
               AND r.start_time < ?
               AND r.end_time > ?
             ORDER BY r.employee_id, r.start_time, r.request_id`,
            [bounds.endExclusiveUtc, bounds.startUtc],
        )
        const calculated = calculatePayrollDrafts({
            employees,
            attendanceRecords,
            overtimeRecords,
            salaryConfigs,
            period,
        })

        const createdPayrolls = []
        for (const payroll of calculated) {
            const [result] = await connection.execute(
                `INSERT INTO PAYROLLS
                    (employee_id, period_start, period_end,
                     total_working_minutes, total_overtime_minutes,
                     gross_salary, total_deductions, net_salary,
                     employee_name_snapshot, employee_type_snapshot,
                     calculation_snapshot, review_warnings, payment_status)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'DRAFT')`,
                [
                    payroll.employee_id,
                    period.start_date,
                    period.end_date,
                    payroll.regular_working_minutes,
                    payroll.confirmed_overtime_minutes,
                    payroll.gross_salary,
                    payroll.total_deductions,
                    payroll.net_salary,
                    payroll.employee_name,
                    payroll.employee_type,
                    JSON.stringify(payroll.calculation_snapshot),
                    JSON.stringify(payroll.warnings),
                ],
            )
            const payrollId = result.insertId
            for (const detail of payroll.details) {
                await connection.execute(
                    `INSERT INTO PAYROLL_DETAILS
                        (payroll_id, item_name, item_type, amount, description,
                         source_type)
                     VALUES (?, ?, ?, ?, ?, ?)`,
                    [
                        payrollId,
                        detail.item_name,
                        detail.item_type,
                        detail.amount,
                        detail.description,
                        detail.source_type,
                    ],
                )
            }
            await insertActivityLog(connection, {
                userId: req.user.user_id,
                action: 'PAYROLL_DRAFT_CREATED',
                payrollId,
                oldValue: null,
                newValue: {
                    month: period.month,
                    employee_id: payroll.employee_id,
                    gross_salary: payroll.gross_salary,
                    review_warning_count: payroll.warnings.length,
                },
            })
            createdPayrolls.push({
                ...payroll,
                payroll_id: payrollId,
                period_start: period.start_date,
                period_end: period.end_date,
                payment_status: 'DRAFT',
                finalized_by: null,
                finalized_at: null,
                review_warnings: payroll.warnings,
                details: payroll.details.map(serializeDetail),
            })
        }

        await connection.commit()
        transactionStarted = false
        return res.status(201).json({
            success: true,
            data: {
                month: period.month,
                period_start: period.start_date,
                period_end: period.end_date,
                payday: period.payday,
                payment_status: 'DRAFT',
                payrolls: createdPayrolls,
            },
        })
    } catch (error) {
        if (transactionStarted) {
            if (!(await rollback(connection))) lockAcquired = false
            transactionStarted = false
        }
        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({
                success: false,
                message: 'Bảng lương cho kỳ này đã tồn tại.',
            })
        }
        return sendDatabaseError(res, 'Failed to create payroll draft', error)
    } finally {
        if (lockAcquired) {
            try {
                await releaseWriteLock(connection)
            } catch (error) {
                console.error('Payroll write lock release error:', error.message)
            }
        }
        if (connection) connection.release()
    }
}

const updatePayrollAdjustments = async (req, res) => {
    const { id } = req.validated.params
    const { adjustments } = req.validated.body
    let connection
    let lockAcquired = false
    let transactionStarted = false
    try {
        connection = await pool.getConnection()
        lockAcquired = await acquireWriteLock(connection)
        if (!lockAcquired) {
            return res.status(503).json({
                success: false,
                message: 'Bảng lương đang được cập nhật. Vui lòng thử lại.',
            })
        }
        await connection.beginTransaction()
        transactionStarted = true
        const [payrolls] = await connection.execute(
            `SELECT payroll_id, employee_id, period_start, period_end,
                    total_working_minutes, total_overtime_minutes,
                    gross_salary, total_deductions, net_salary, payment_status,
                    employee_name_snapshot, employee_type_snapshot,
                    calculation_snapshot, review_warnings,
                    finalized_by, finalized_at
             FROM PAYROLLS WHERE payroll_id = ? FOR UPDATE`,
            [id],
        )
        const payroll = payrolls[0]
        if (!payroll) {
            if (!(await rollback(connection))) lockAcquired = false
            transactionStarted = false
            return res.status(404).json({
                success: false,
                message: 'Không tìm thấy bảng lương.',
            })
        }
        if (payroll.payment_status !== 'DRAFT') {
            if (!(await rollback(connection))) lockAcquired = false
            transactionStarted = false
            return res.status(409).json({
                success: false,
                message: 'Không thể điều chỉnh bảng lương đã chốt.',
            })
        }

        const [details] = await connection.execute(
            `SELECT detail_id, item_name, item_type, amount, description,
                    source_type
             FROM PAYROLL_DETAILS
             WHERE payroll_id = ?
             ORDER BY detail_id
             FOR UPDATE`,
            [id],
        )
        const previousAdjustments = details
            .filter((detail) => detail.source_type === 'MANAGER_ADJUSTMENT')
            .map(serializeDetail)
        const baseDetails = details.filter(
            (detail) => detail.source_type !== 'MANAGER_ADJUSTMENT',
        )
        const baseIncome = sumCents(
            baseDetails,
            (detail) => detail.item_type === 'INCOME',
        )
        const baseDeductions = sumCents(
            baseDetails,
            (detail) => detail.item_type === 'DEDUCTION',
        )
        const manualIncome = adjustments
            .filter((item) => item.item_type === 'INCOME')
            .reduce((sum, item) => sum + (payrollAmountToCents(item.amount) ?? 0n), 0n)
        const manualDeductions = adjustments
            .filter((item) => item.item_type === 'DEDUCTION')
            .reduce((sum, item) => sum + (payrollAmountToCents(item.amount) ?? 0n), 0n)
        const grossCents = baseIncome + manualIncome
        const deductionsCents = baseDeductions + manualDeductions
        const netCents = grossCents - deductionsCents
        if (
            grossCents > MAX_DATABASE_CENTS ||
            deductionsCents > MAX_DATABASE_CENTS ||
            netCents < 0n ||
            netCents > MAX_DATABASE_CENTS
        ) {
            if (!(await rollback(connection))) lockAcquired = false
            transactionStarted = false
            return res.status(400).json({
                success: false,
                message: 'Các khoản điều chỉnh vượt giới hạn hoặc làm thực nhận âm.',
            })
        }

        await connection.execute(
            `DELETE FROM PAYROLL_DETAILS
             WHERE payroll_id = ? AND source_type = 'MANAGER_ADJUSTMENT'`,
            [id],
        )
        for (const adjustment of adjustments) {
            await connection.execute(
                `INSERT INTO PAYROLL_DETAILS
                    (payroll_id, item_name, item_type, amount, description,
                     source_type)
                 VALUES (?, ?, ?, ?, ?, 'MANAGER_ADJUSTMENT')`,
                [
                    id,
                    adjustment.item_name,
                    adjustment.item_type,
                    adjustment.amount.toFixed(2),
                    adjustment.description,
                ],
            )
        }
        await connection.execute(
            `UPDATE PAYROLLS
             SET gross_salary = ?, total_deductions = ?, net_salary = ?
             WHERE payroll_id = ? AND payment_status = 'DRAFT'`,
            [
                payrollAmountFromCents(grossCents),
                payrollAmountFromCents(deductionsCents),
                payrollAmountFromCents(netCents),
                id,
            ],
        )
        await insertActivityLog(connection, {
            userId: req.user.user_id,
            action: 'PAYROLL_ADJUSTMENTS_UPDATED',
            payrollId: id,
            oldValue: {
                adjustments: previousAdjustments,
                gross_salary: Number(payroll.gross_salary),
                total_deductions: Number(payroll.total_deductions),
                net_salary: Number(payroll.net_salary),
            },
            newValue: {
                adjustments,
                gross_salary: Number(payrollAmountFromCents(grossCents)),
                total_deductions: Number(payrollAmountFromCents(deductionsCents)),
                net_salary: Number(payrollAmountFromCents(netCents)),
            },
        })
        const [updatedPayrolls] = await connection.execute(
            `SELECT p.payroll_id, p.employee_id,
                    p.employee_name_snapshot, p.employee_type_snapshot,
                    DATE_FORMAT(p.period_start, '%Y-%m-%d') AS period_start,
                    DATE_FORMAT(p.period_end, '%Y-%m-%d') AS period_end,
                    p.total_working_minutes, p.total_overtime_minutes,
                    p.gross_salary, p.total_deductions, p.net_salary,
                    p.payment_status, p.finalized_by,
                    DATE_FORMAT(p.finalized_at, '%Y-%m-%d %H:%i:%s') AS finalized_at,
                    p.calculation_snapshot, p.review_warnings,
                    e.full_name AS employee_name, e.employee_type
             FROM PAYROLLS p
             INNER JOIN EMPLOYEES e ON e.employee_id = p.employee_id
             WHERE p.payroll_id = ?`,
            [id],
        )
        const [updatedDetails] = await connection.execute(
            `SELECT detail_id, payroll_id, item_name, item_type, amount,
                    description, source_type
             FROM PAYROLL_DETAILS WHERE payroll_id = ? ORDER BY detail_id`,
            [id],
        )
        await connection.commit()
        transactionStarted = false
        return res.json({
            success: true,
            data: serializePayroll(updatedPayrolls[0], updatedDetails),
        })
    } catch (error) {
        if (transactionStarted) {
            if (!(await rollback(connection))) lockAcquired = false
            transactionStarted = false
        }
        return sendDatabaseError(res, 'Failed to update payroll adjustments', error)
    } finally {
        if (lockAcquired) {
            try {
                await releaseWriteLock(connection)
            } catch (error) {
                console.error('Payroll write lock release error:', error.message)
            }
        }
        if (connection) connection.release()
    }
}

const finalizePayrollMonth = async (req, res) => {
    const period = createPayrollPeriod(req.validated.params.month)
    if (!period) {
        return res.status(400).json({
            success: false,
            message: 'Chỉ có thể chốt bảng lương của tháng đã kết thúc.',
        })
    }
    const { acknowledge_warnings: acknowledgeWarnings } = req.validated.body
    let connection
    let lockAcquired = false
    let transactionStarted = false
    try {
        connection = await pool.getConnection()
        lockAcquired = await acquireWriteLock(connection)
        if (!lockAcquired) {
            return res.status(503).json({
                success: false,
                message: 'Bảng lương đang được cập nhật. Vui lòng thử lại.',
            })
        }
        await connection.beginTransaction()
        transactionStarted = true
        const [payrolls] = await connection.execute(
            `SELECT payroll_id, employee_id, gross_salary, total_deductions,
                    net_salary, payment_status, review_warnings
             FROM PAYROLLS
             WHERE period_start = ? AND period_end = ?
             ORDER BY employee_id
             FOR UPDATE`,
            [period.start_date, period.end_date],
        )
        if (payrolls.length === 0) {
            if (!(await rollback(connection))) lockAcquired = false
            transactionStarted = false
            return res.status(404).json({
                success: false,
                message: 'Chưa có bảng lương nháp cho kỳ này.',
            })
        }
        if (payrolls.some((payroll) => payroll.payment_status !== 'DRAFT')) {
            if (!(await rollback(connection))) lockAcquired = false
            transactionStarted = false
            return res.status(409).json({
                success: false,
                message: 'Kỳ lương đã được chốt hoặc có trạng thái không đồng nhất.',
            })
        }
        const hasWarnings = payrolls.some(
            (payroll) => parseJson(payroll.review_warnings, []).length > 0,
        )
        if (hasWarnings && !acknowledgeWarnings) {
            if (!(await rollback(connection))) lockAcquired = false
            transactionStarted = false
            return res.status(409).json({
                success: false,
                message: 'Cần xác nhận đã rà soát toàn bộ cảnh báo trước khi chốt.',
            })
        }

        for (const payroll of payrolls) {
            const [result] = await connection.execute(
                `UPDATE PAYROLLS
                 SET payment_status = 'FINALIZED', finalized_by = ?,
                     finalized_at = CURRENT_TIMESTAMP
                 WHERE payroll_id = ? AND payment_status = 'DRAFT'`,
                [req.user.user_id, payroll.payroll_id],
            )
            if (result.affectedRows !== 1) {
                throw new Error('Payroll changed while finalization was in progress')
            }
            await insertActivityLog(connection, {
                userId: req.user.user_id,
                action: 'PAYROLL_FINALIZED',
                payrollId: payroll.payroll_id,
                oldValue: { payment_status: 'DRAFT' },
                newValue: {
                    payment_status: 'FINALIZED',
                    month: period.month,
                    warnings_acknowledged: acknowledgeWarnings,
                    gross_salary: Number(payroll.gross_salary),
                    total_deductions: Number(payroll.total_deductions),
                    net_salary: Number(payroll.net_salary),
                },
            })
        }
        const updatedPayrolls = await fetchPayrolls(connection, period)
        await connection.commit()
        transactionStarted = false
        return res.json({
            success: true,
            data: {
                month: period.month,
                period_start: period.start_date,
                period_end: period.end_date,
                payday: period.payday,
                payment_status: 'FINALIZED',
                payrolls: updatedPayrolls,
            },
        })
    } catch (error) {
        if (transactionStarted) {
            if (!(await rollback(connection))) lockAcquired = false
            transactionStarted = false
        }
        return sendDatabaseError(res, 'Failed to finalize payroll', error)
    } finally {
        if (lockAcquired) {
            try {
                await releaseWriteLock(connection)
            } catch (error) {
                console.error('Payroll write lock release error:', error.message)
            }
        }
        if (connection) connection.release()
    }
}

export {
    createPayrollDrafts,
    finalizePayrollMonth,
    getPayrollHistory,
    getPersonalPayslips,
    getPayrolls,
    updatePayrollAdjustments,
}
