import pool from '../config/db.js'

const shiftSelect = `
    SELECT shift_id, employee_id,
           DATE_FORMAT(work_date, '%Y-%m-%d') AS work_date,
           start_time, end_time,
           shift_status, created_at
    FROM shifts
`

const employeeAccountFilter = `employee_id IN (
    SELECT e.employee_id
    FROM employees e
    INNER JOIN users u ON u.user_id = e.user_id
    WHERE u.role = 'EMPLOYEE'
)`

const publishedWeekFilter = `EXISTS (
    SELECT 1
    FROM weekly_schedules ws
    WHERE ws.week_start = DATE_SUB(
        shifts.work_date,
        INTERVAL WEEKDAY(shifts.work_date) DAY
    )
      AND ws.is_published = TRUE
)`

const sendDatabaseError = (res, message, error) => {
    console.error(`${message}:`, error.message)
    return res.status(500).json({ success: false, message })
}

const rollback = async (connection) => {
    try {
        await connection.rollback()
    } catch (error) {
        console.error('Shift transaction rollback error:', error.message)
    }
}

const isPublishedValue = (value) =>
    value === true || value === 1 || value === '1'

const resolveEmployeeId = async (database, userId) => {
    const [employees] = await database.execute(
        `SELECT e.employee_id
         FROM employees e
         INNER JOIN users u ON u.user_id = e.user_id
         WHERE u.user_id = ?
         LIMIT 1`,
        [userId],
    )

    return employees[0]?.employee_id ?? null
}

const getEmployeeForUpdate = async (connection, employeeId) => {
    const [employees] = await connection.execute(
        `SELECT e.employee_id, e.employment_status, u.account_status,
                u.role AS user_role
         FROM employees e
         INNER JOIN users u ON u.user_id = e.user_id
         WHERE e.employee_id = ?
         FOR UPDATE`,
        [employeeId],
    )

    return employees[0] ?? null
}

const findOverlappingShift = async (
    connection,
    { employeeId, workDate, startTime, endTime, excludedShiftId },
) => {
    const excludedShiftClause =
        excludedShiftId == null ? '' : 'AND shift_id <> ?'
    const params = [employeeId, workDate, endTime, startTime]
    if (excludedShiftId != null) {
        params.push(excludedShiftId)
    }

    const [shifts] = await connection.execute(
        `SELECT shift_id
         FROM shifts
         WHERE employee_id = ?
           AND work_date = ?
           AND shift_status <> 'CANCELLED'
           AND start_time < ?
           AND end_time > ?
           ${excludedShiftClause}
         LIMIT 1
         FOR UPDATE`,
        params,
    )

    return shifts.length > 0
}

const getShifts = async (req, res) => {
    const {
        week_start: weekStart,
        week_end: weekEnd,
        employee_id: employeeIdFilter,
    } = req.validated.query

    const where = ['work_date BETWEEN ? AND ?']
    const params = [weekStart, weekEnd]

    if (req.user.role === 'MANAGER') {
        where.push(employeeAccountFilter)
        if (employeeIdFilter !== undefined) {
            where.push('employee_id = ?')
            params.push(employeeIdFilter)
        }
    } else {
        try {
            const employeeId = await resolveEmployeeId(pool, req.user.user_id)
            if (employeeId == null) {
                return res.status(404).json({
                    success: false,
                    message: 'Employee record not found',
                })
            }
            where.push(
                'employee_id = ?',
                "shift_status = 'PUBLISHED'",
                publishedWeekFilter,
            )
            params.push(employeeId)
        } catch (error) {
            return sendDatabaseError(res, 'Failed to retrieve shifts', error)
        }
    }

    try {
        const [shifts] = await pool.execute(
            `${shiftSelect}
             WHERE ${where.join(' AND ')}
             ORDER BY work_date, start_time, shift_id`,
            params,
        )
        const [weeks] = await pool.execute(
            `SELECT is_published
             FROM weekly_schedules
             WHERE week_start = ?`,
            [weekStart],
        )

        return res.json({
            success: true,
            data: shifts,
            meta: { is_published: isPublishedValue(weeks[0]?.is_published) },
        })
    } catch (error) {
        return sendDatabaseError(res, 'Failed to retrieve shifts', error)
    }
}

const getShiftById = async (req, res) => {
    const shiftId = req.validated.params.id

    try {
        const params = [shiftId]
        let accessFilter = ''

        if (req.user.role === 'MANAGER') {
            accessFilter = `AND ${employeeAccountFilter}`
        } else {
            const employeeId = await resolveEmployeeId(pool, req.user.user_id)
            if (employeeId == null) {
                return res.status(404).json({
                    success: false,
                    message: 'Shift not found',
                })
            }
            accessFilter = `AND employee_id = ?
                AND shift_status = 'PUBLISHED'
                AND ${publishedWeekFilter}`
            params.push(employeeId)
        }

        const [shifts] = await pool.execute(
            `${shiftSelect}
             WHERE shift_id = ? ${accessFilter}`,
            params,
        )

        if (shifts.length === 0) {
            return res.status(404).json({
                success: false,
                message: 'Shift not found',
            })
        }

        return res.json({ success: true, data: shifts[0] })
    } catch (error) {
        return sendDatabaseError(res, 'Failed to retrieve shift', error)
    }
}

const createShift = async (req, res) => {
    const {
        employee_id: employeeId,
        work_date: workDate,
        start_time: startTime,
        end_time: endTime,
    } = req.validated.body

    let connection
    let transactionStarted = false

    try {
        connection = await pool.getConnection()
        await connection.beginTransaction()
        transactionStarted = true

        const employee = await getEmployeeForUpdate(connection, employeeId)
        if (!employee) {
            await rollback(connection)
            transactionStarted = false
            return res.status(404).json({
                success: false,
                message: 'Employee not found',
            })
        }
        if (employee.user_role !== 'EMPLOYEE') {
            await rollback(connection)
            transactionStarted = false
            return res.status(404).json({
                success: false,
                message: 'Employee not found',
            })
        }
        if (
            employee.employment_status !== 'ACTIVE' ||
            employee.account_status !== 'ACTIVE'
        ) {
            await rollback(connection)
            transactionStarted = false
            return res.status(400).json({
                success: false,
                message: 'Shifts can only be assigned to active employees',
            })
        }

        const overlaps = await findOverlappingShift(connection, {
            employeeId,
            workDate,
            startTime,
            endTime,
        })
        if (overlaps) {
            await rollback(connection)
            transactionStarted = false
            return res.status(409).json({
                success: false,
                message: 'The shift overlaps an existing non-cancelled shift',
            })
        }

        const [result] = await connection.execute(
            `INSERT INTO shifts
                (employee_id, work_date, start_time, end_time, shift_status)
             VALUES (?, ?, ?, ?, 'DRAFT')`,
            [employeeId, workDate, startTime, endTime],
        )

        const [shifts] = await connection.execute(
            `${shiftSelect} WHERE shift_id = ?`,
            [result.insertId],
        )

        await connection.commit()
        transactionStarted = false

        return res.status(201).json({ success: true, data: shifts[0] })
    } catch (error) {
        if (connection && transactionStarted) {
            await rollback(connection)
        }
        return sendDatabaseError(res, 'Failed to create shift', error)
    } finally {
        if (connection) {
            connection.release()
        }
    }
}

const updateShift = async (req, res) => {
    const shiftId = req.validated.params.id
    const {
        employee_id: employeeId,
        work_date: workDate,
        start_time: startTime,
        end_time: endTime,
    } = req.validated.body

    let connection
    let transactionStarted = false

    try {
        connection = await pool.getConnection()
        await connection.beginTransaction()
        transactionStarted = true

        const [initialShifts] = await connection.execute(
            'SELECT employee_id FROM shifts WHERE shift_id = ?',
            [shiftId],
        )
        if (initialShifts.length === 0) {
            await rollback(connection)
            transactionStarted = false
            return res.status(404).json({
                success: false,
                message: 'Shift not found',
            })
        }

        const initialEmployeeId = initialShifts[0].employee_id
        const employeeIds = [...new Set([initialEmployeeId, employeeId])].sort(
            (left, right) => left - right,
        )
        const placeholders = employeeIds.map(() => '?').join(', ')
        const [employees] = await connection.execute(
            `SELECT e.employee_id, e.employment_status, u.account_status,
                    u.role AS user_role
             FROM employees e
             INNER JOIN users u ON u.user_id = e.user_id
             WHERE e.employee_id IN (${placeholders})
             ORDER BY e.employee_id
             FOR UPDATE`,
            employeeIds,
        )

        const targetEmployee = employees.find(
            (employee) => employee.employee_id === employeeId,
        )
        const initialEmployee = employees.find(
            (employee) => employee.employee_id === initialEmployeeId,
        )
        if (
            !targetEmployee ||
            !initialEmployee ||
            initialEmployee.user_role !== 'EMPLOYEE'
        ) {
            await rollback(connection)
            transactionStarted = false
            return res.status(404).json({
                success: false,
                message: 'Employee not found',
            })
        }
        if (targetEmployee.user_role !== 'EMPLOYEE') {
            await rollback(connection)
            transactionStarted = false
            return res.status(404).json({
                success: false,
                message: 'Employee not found',
            })
        }
        if (
            targetEmployee.employment_status !== 'ACTIVE' ||
            targetEmployee.account_status !== 'ACTIVE'
        ) {
            await rollback(connection)
            transactionStarted = false
            return res.status(400).json({
                success: false,
                message: 'Shifts can only be assigned to active employees',
            })
        }

        const [currentShifts] = await connection.execute(
            `${shiftSelect} WHERE shift_id = ? FOR UPDATE`,
            [shiftId],
        )
        if (currentShifts.length === 0) {
            await rollback(connection)
            transactionStarted = false
            return res.status(404).json({
                success: false,
                message: 'Shift not found',
            })
        }
        if (currentShifts[0].employee_id !== initialEmployeeId) {
            await rollback(connection)
            transactionStarted = false
            return res.status(409).json({
                success: false,
                message: 'The shift changed while being edited. Please reload and try again.',
            })
        }
        if (currentShifts[0].shift_status === 'PUBLISHED') {
            const [destinationWeeks] = await connection.execute(
                `SELECT is_published
                 FROM weekly_schedules
                 WHERE week_start = DATE_SUB(
                     ?,
                     INTERVAL WEEKDAY(?) DAY
                 )
                 FOR UPDATE`,
                [workDate, workDate],
            )
            if (!isPublishedValue(destinationWeeks[0]?.is_published)) {
                await rollback(connection)
                transactionStarted = false
                return res.status(409).json({
                    success: false,
                    message: 'Published shifts can only be moved to a published week',
                })
            }
        }

        const overlaps = await findOverlappingShift(connection, {
            employeeId,
            workDate,
            startTime,
            endTime,
            excludedShiftId: shiftId,
        })
        if (overlaps) {
            await rollback(connection)
            transactionStarted = false
            return res.status(409).json({
                success: false,
                message: 'The shift overlaps an existing non-cancelled shift',
            })
        }

        await connection.execute(
            `UPDATE shifts
             SET employee_id = ?, work_date = ?, start_time = ?, end_time = ?
             WHERE shift_id = ?`,
            [employeeId, workDate, startTime, endTime, shiftId],
        )
        const [updatedShifts] = await connection.execute(
            `${shiftSelect} WHERE shift_id = ?`,
            [shiftId],
        )

        await connection.commit()
        transactionStarted = false

        return res.json({ success: true, data: updatedShifts[0] })
    } catch (error) {
        if (connection && transactionStarted) {
            await rollback(connection)
        }
        return sendDatabaseError(res, 'Failed to update shift', error)
    } finally {
        if (connection) {
            connection.release()
        }
    }
}

const publishShifts = async (req, res) => {
    const {
        week_start: weekStart,
        week_end: weekEnd,
    } = req.validated.body

    let connection
    let transactionStarted = false

    try {
        connection = await pool.getConnection()
        await connection.beginTransaction()
        transactionStarted = true

        await connection.execute(
            'INSERT IGNORE INTO weekly_schedules (week_start) VALUES (?)',
            [weekStart],
        )
        await connection.execute(
            `SELECT week_start
             FROM weekly_schedules
             WHERE week_start = ?
             FOR UPDATE`,
            [weekStart],
        )

        const [result] = await connection.execute(
            `UPDATE shifts s
             INNER JOIN employees e ON e.employee_id = s.employee_id
             INNER JOIN users u ON u.user_id = e.user_id
             SET s.shift_status = 'PUBLISHED'
             WHERE u.role = 'EMPLOYEE'
               AND s.work_date BETWEEN ? AND ?
               AND s.shift_status = 'DRAFT'`,
            [weekStart, weekEnd],
        )
        await connection.execute(
            `UPDATE weekly_schedules
             SET is_published = TRUE, published_by = ?
             WHERE week_start = ?`,
            [req.user.user_id, weekStart],
        )

        await connection.commit()
        transactionStarted = false

        return res.json({
            success: true,
            data: { published_count: result.affectedRows },
        })
    } catch (error) {
        if (connection && transactionStarted) {
            await rollback(connection)
        }
        return sendDatabaseError(res, 'Failed to publish shifts', error)
    } finally {
        if (connection) {
            connection.release()
        }
    }
}

const cancelShift = async (req, res) => {
    const shiftId = req.validated.params.id

    let connection
    let transactionStarted = false

    try {
        connection = await pool.getConnection()
        await connection.beginTransaction()
        transactionStarted = true

        const [shifts] = await connection.execute(
            `${shiftSelect}
             WHERE shift_id = ? AND ${employeeAccountFilter}
             FOR UPDATE`,
            [shiftId],
        )
        if (shifts.length === 0) {
            await rollback(connection)
            transactionStarted = false
            return res.status(404).json({
                success: false,
                message: 'Shift not found',
            })
        }

        await connection.execute(
            `UPDATE shifts
             SET shift_status = 'CANCELLED'
             WHERE shift_id = ? AND ${employeeAccountFilter}`,
            [shiftId],
        )
        const [cancelledShifts] = await connection.execute(
            `${shiftSelect} WHERE shift_id = ?`,
            [shiftId],
        )

        await connection.commit()
        transactionStarted = false

        return res.json({ success: true, data: cancelledShifts[0] })
    } catch (error) {
        if (connection && transactionStarted) {
            await rollback(connection)
        }
        return sendDatabaseError(res, 'Failed to cancel shift', error)
    } finally {
        if (connection) {
            connection.release()
        }
    }
}

export {
    getShifts,
    getShiftById,
    createShift,
    updateShift,
    publishShifts,
    cancelShift,
}
