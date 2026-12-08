import pool from '../config/db.js'

const getMonthPeriod = (month) => {
    const [year, monthNumber] = month.split('-').map(Number)
    const endDay = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate()
    return {
        month,
        start_date: `${month}-01`,
        end_date: `${month}-${String(endDay).padStart(2, '0')}`,
    }
}

const sendDatabaseError = (res, label, error) => {
    console.error(`${label}:`, error.message)
    return res.status(500).json({
        success: false,
        message: 'Không thể tải dữ liệu báo cáo. Vui lòng thử lại.',
    })
}

export const getManagerDashboard = async (req, res) => {
    const period = getMonthPeriod(req.validated.query.month)
    try {
        const [employeeRows] = await pool.execute(
            `SELECT COUNT(*) AS total_employees,
                    COUNT(CASE WHEN e.employment_status = 'ACTIVE' THEN 1 END) AS active_employees,
                    COUNT(CASE WHEN e.employment_status = 'ON_LEAVE' THEN 1 END) AS on_leave_employees,
                    COUNT(CASE WHEN e.employment_status = 'RESIGNED' THEN 1 END) AS resigned_employees
             FROM employees e
             INNER JOIN users u ON u.user_id = e.user_id
             WHERE u.role = 'EMPLOYEE'`,
        )
        const [scheduleRows] = await pool.execute(
            `SELECT COUNT(DISTINCT s.shift_id) AS published_shift_count
             FROM shifts s
             INNER JOIN employees e ON e.employee_id = s.employee_id
             INNER JOIN users u ON u.user_id = e.user_id
             INNER JOIN weekly_schedules ws
                ON ws.week_start = DATE_SUB(
                    s.work_date,
                    INTERVAL WEEKDAY(s.work_date) DAY
                )
             WHERE u.role = 'EMPLOYEE'
               AND s.shift_status = 'PUBLISHED'
               AND ws.is_published = TRUE
               AND s.work_date BETWEEN ? AND ?`,
            [period.start_date, period.end_date],
        )
        const employees = employeeRows[0] ?? {}
        const schedules = scheduleRows[0] ?? {}

        return res.json({
            success: true,
            data: {
                ...period,
                personnel: {
                    total_employees: Number(employees.total_employees ?? 0),
                    active_employees: Number(employees.active_employees ?? 0),
                    on_leave_employees: Number(employees.on_leave_employees ?? 0),
                    resigned_employees: Number(employees.resigned_employees ?? 0),
                },
                published_shift_count: Number(
                    schedules.published_shift_count ?? 0,
                ),
            },
        })
    } catch (error) {
        return sendDatabaseError(
            res,
            'Failed to retrieve manager dashboard summary',
            error,
        )
    }
}

export const getManagerReport = async (req, res) => {
    const period = getMonthPeriod(req.validated.query.month)
    try {
        const [rows] = await pool.execute(
            `SELECT COUNT(*) AS finalized_payroll_count,
                    COALESCE(SUM(gross_salary), 0) AS total_gross_salary,
                    COALESCE(SUM(total_deductions), 0) AS total_deductions,
                    COALESCE(SUM(net_salary), 0) AS total_net_salary
             FROM payrolls
             WHERE period_start = ?
               AND period_end = ?
               AND payment_status IN ('FINALIZED', 'PAID')`,
            [period.start_date, period.end_date],
        )
        const payroll = rows[0] ?? {}

        return res.json({
            success: true,
            data: {
                ...period,
                finalized_payroll_count: Number(
                    payroll.finalized_payroll_count ?? 0,
                ),
                total_gross_salary: Number(payroll.total_gross_salary ?? 0),
                total_deductions: Number(payroll.total_deductions ?? 0),
                total_net_salary: Number(payroll.total_net_salary ?? 0),
            },
        })
    } catch (error) {
        return sendDatabaseError(res, 'Failed to retrieve manager report', error)
    }
}
