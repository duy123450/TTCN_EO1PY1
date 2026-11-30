import pool from '../config/db.js'

const employeeAccountFilter = `employee_id IN (
    SELECT e.employee_id
    FROM employees e
    INNER JOIN users u ON u.user_id = e.user_id
    WHERE u.role = 'EMPLOYEE'
)`

const sendDatabaseError = (res, message, error) => {
    console.error(`${message}:`, error.message)
    return res.status(500).json({ success: false, message })
}

const rollback = async (connection) => {
    try {
        await connection.rollback()
    } catch (error) {
        console.error('Availability transaction rollback error:', error.message)
    }
}

const isPublishedValue = (value) =>
    value === true || value === 1 || value === '1'

const resolveEmployeeId = async (database, userId, lock = false) => {
    const lockClause = lock ? 'FOR UPDATE' : ''
    const [employees] = await database.execute(
        `SELECT e.employee_id
         FROM employees e
         INNER JOIN users u ON u.user_id = e.user_id
         WHERE u.user_id = ?
         ${lockClause}`,
        [userId],
    )

    return employees[0]?.employee_id ?? null
}

const isAvailabilityLocked = async (database, weekStart) => {
    const [weeks] = await database.execute(
        `SELECT is_published
         FROM weekly_schedules
         WHERE week_start = ?`,
        [weekStart],
    )

    return isPublishedValue(weeks[0]?.is_published)
}

const getAvailability = async (req, res) => {
    const {
        week_start: weekStart,
        employee_id: employeeIdFilter,
    } = req.validated.query

    const where = ['week_start = ?']
    const params = [weekStart]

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
            where.push('employee_id = ?')
            params.push(employeeId)
        } catch (error) {
            return sendDatabaseError(
                res,
                'Failed to retrieve availability',
                error,
            )
        }
    }

    try {
        const [records] = await pool.execute(
            `SELECT availability_id, employee_id,
                    DATE_FORMAT(week_start, '%Y-%m-%d') AS week_start,
                    day_of_week,
                    start_time, end_time, is_off
             FROM availability
             WHERE ${where.join(' AND ')}
             ORDER BY employee_id, day_of_week, start_time, availability_id`,
            params,
        )
        const locked = await isAvailabilityLocked(pool, weekStart)

        return res.json({
            success: true,
            data: records,
            meta: { is_locked: locked },
        })
    } catch (error) {
        return sendDatabaseError(res, 'Failed to retrieve availability', error)
    }
}

const replaceMyAvailability = async (req, res) => {
    const {
        week_start: weekStart,
        availability: availabilityRecords,
    } = req.validated.body

    let connection
    let transactionStarted = false

    try {
        connection = await pool.getConnection()
        await connection.beginTransaction()
        transactionStarted = true

        const employeeId = await resolveEmployeeId(
            connection,
            req.user.user_id,
            true,
        )
        if (employeeId == null) {
            await rollback(connection)
            transactionStarted = false
            return res.status(404).json({
                success: false,
                message: 'Employee record not found',
            })
        }

        await connection.execute(
            'INSERT IGNORE INTO weekly_schedules (week_start) VALUES (?)',
            [weekStart],
        )
        const [weeks] = await connection.execute(
            `SELECT is_published
             FROM weekly_schedules
             WHERE week_start = ?
             FOR UPDATE`,
            [weekStart],
        )
        if (isPublishedValue(weeks[0]?.is_published)) {
            await rollback(connection)
            transactionStarted = false
            return res.status(409).json({
                success: false,
                message:
                    'Availability is locked because the weekly schedule has been published',
            })
        }

        await connection.execute(
            'DELETE FROM availability WHERE employee_id = ? AND week_start = ?',
            [employeeId, weekStart],
        )

        if (availabilityRecords.length > 0) {
            const valueGroups = availabilityRecords.map(() => '(?, ?, ?, ?, ?, ?)').join(', ')
            const values = availabilityRecords.flatMap((record) => [
                employeeId,
                weekStart,
                record.day_of_week,
                record.start_time,
                record.end_time,
                record.is_off,
            ])
            await connection.execute(
                `INSERT INTO availability
                    (employee_id, week_start, day_of_week, start_time, end_time, is_off)
                 VALUES ${valueGroups}`,
                values,
            )
        }

        const [records] = await connection.execute(
            `SELECT availability_id, employee_id,
                    DATE_FORMAT(week_start, '%Y-%m-%d') AS week_start,
                    day_of_week,
                    start_time, end_time, is_off
             FROM availability
             WHERE employee_id = ? AND week_start = ?
             ORDER BY day_of_week, start_time, availability_id`,
            [employeeId, weekStart],
        )

        await connection.commit()
        transactionStarted = false

        return res.json({
            success: true,
            data: records,
            meta: { is_locked: false },
        })
    } catch (error) {
        if (connection && transactionStarted) {
            await rollback(connection)
        }
        return sendDatabaseError(res, 'Failed to save availability', error)
    } finally {
        if (connection) {
            connection.release()
        }
    }
}

export { getAvailability, replaceMyAvailability }
