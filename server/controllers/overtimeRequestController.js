import pool from '../config/db.js'
import {
    parseUtcDateTime,
    parseVietnamLocalDateTime,
    toUtcMysqlDateTime,
    toVietnamLocalMysqlDateTime,
} from '../utils/overtimeTime.js'
import { hasOverlappingAssignedShift } from '../services/overtimeSchedule.js'

const requestSelect = `
    SELECT r.request_id, r.employee_id, 'OVERTIME' AS request_type,
           DATE_FORMAT(r.start_time, '%Y-%m-%d %H:%i:%s') AS start_time,
           DATE_FORMAT(r.end_time, '%Y-%m-%d %H:%i:%s') AS end_time,
           r.reason, r.status, r.confirmed_minutes, r.reviewed_by,
           DATE_FORMAT(r.reviewed_at, '%Y-%m-%d %H:%i:%s') AS reviewed_at,
           DATE_FORMAT(r.created_at, '%Y-%m-%d %H:%i:%s') AS created_at,
           e.full_name AS employee_name,
           reviewer.username AS reviewer_name,
           employee_user.user_id AS employee_user_id
    FROM requests r
    INNER JOIN employees e ON e.employee_id = r.employee_id
    INNER JOIN users employee_user ON employee_user.user_id = e.user_id
    LEFT JOIN users reviewer ON reviewer.user_id = r.reviewed_by
`

const sendDatabaseError = (res, message, error) => {
    console.error(`${message}:`, error.message)
    return res.status(500).json({ success: false, message })
}

const rollback = async (connection) => {
    try {
        await connection.rollback()
    } catch (error) {
        console.error('Overtime transaction rollback error:', error.message)
    }
}

const getEmployeeId = async (database, userId, lock = false) => {
    const [employees] = await database.execute(
        `SELECT e.employee_id
         FROM employees e
         INNER JOIN users u ON u.user_id = e.user_id
         WHERE u.user_id = ? AND u.role = 'EMPLOYEE'
         LIMIT 1
         ${lock ? 'FOR UPDATE' : ''}`,
        [userId],
    )
    return employees[0]?.employee_id ?? null
}

const writeActivity = async (
    connection,
    { userId, action, requestId, oldValue, newValue },
) => {
    await connection.execute(
        `INSERT INTO activity_logs
            (user_id, action, entity_type, entity_id, old_value, new_value,
             created_at)
         VALUES (?, ?, 'REQUEST', ?, ?, ?, UTC_TIMESTAMP())`,
        [
            userId,
            action,
            requestId,
            oldValue == null ? null : JSON.stringify(oldValue),
            JSON.stringify(newValue),
        ],
    )
}

const getRequestById = async (connection, requestId) => {
    const [requests] = await connection.execute(
        `${requestSelect}
         WHERE r.request_id = ? AND r.request_type = 'OVERTIME'`,
        [requestId],
    )
    const request = requests[0]
    if (!request) return null
    const { employee_user_id: _employeeUserId, ...publicRequest } = request
    return publicRequest
}

export const submitOvertimeRequest = async (req, res) => {
    const { start_time: localStartInput, end_time: localEndInput, reason } =
        req.validated.body
    const start = parseVietnamLocalDateTime(localStartInput)
    const end = parseVietnamLocalDateTime(localEndInput)
    if (!start || !end || end <= start) {
        return res.status(400).json({
            success: false,
            message: 'Enter a valid overtime interval with end later than start',
        })
    }

    let connection
    let transactionStarted = false
    try {
        connection = await pool.getConnection()
        await connection.beginTransaction()
        transactionStarted = true

        const employeeId = await getEmployeeId(
            connection,
            req.user.user_id,
            true,
        )
        if (employeeId == null) {
            await rollback(connection)
            transactionStarted = false
            return res.status(404).json({
                success: false,
                message: 'Employee profile was not found',
            })
        }

        const startUtc = toUtcMysqlDateTime(start)
        const endUtc = toUtcMysqlDateTime(end)
        const localStart = toVietnamLocalMysqlDateTime(start)
        const localEnd = toVietnamLocalMysqlDateTime(end)
        const overlapsShift = await hasOverlappingAssignedShift(
            connection,
            employeeId,
            localStart,
            localEnd,
        )
        if (overlapsShift) {
            await rollback(connection)
            transactionStarted = false
            return res.status(409).json({
                success: false,
                message: 'Overtime must be entirely outside assigned shifts',
            })
        }

        const [result] = await connection.execute(
            `INSERT INTO requests
                (employee_id, request_type, start_time, end_time, reason,
                 status, created_at)
             VALUES (?, 'OVERTIME', ?, ?, ?, 'PENDING', UTC_TIMESTAMP())`,
            [employeeId, startUtc, endUtc, reason],
        )
        await writeActivity(connection, {
            userId: req.user.user_id,
            action: 'OVERTIME_REQUEST_SUBMITTED',
            requestId: result.insertId,
            oldValue: null,
            newValue: {
                request_id: result.insertId,
                employee_id: employeeId,
                request_type: 'OVERTIME',
                start_time: startUtc,
                end_time: endUtc,
                reason,
                status: 'PENDING',
            },
        })
        const request = await getRequestById(connection, result.insertId)

        await connection.commit()
        transactionStarted = false
        return res.status(201).json({ success: true, data: request })
    } catch (error) {
        if (connection && transactionStarted) await rollback(connection)
        return sendDatabaseError(res, 'Failed to submit overtime request', error)
    } finally {
        if (connection) connection.release()
    }
}

export const getMyOvertimeRequests = async (req, res) => {
    try {
        const employeeId = await getEmployeeId(pool, req.user.user_id)
        if (employeeId == null) {
            return res.status(404).json({
                success: false,
                message: 'Employee profile was not found',
            })
        }

        const conditions = [
            "r.request_type = 'OVERTIME'",
            'r.employee_id = ?',
        ]
        const params = [employeeId]
        if (req.validated.query.status) {
            conditions.push('r.status = ?')
            params.push(req.validated.query.status)
        }
        const [requests] = await pool.execute(
            `${requestSelect}
             WHERE ${conditions.join(' AND ')}
             ORDER BY r.created_at DESC, r.request_id DESC`,
            params,
        )
        return res.json({
            success: true,
            data: requests.map(({ employee_user_id: _id, ...request }) => request),
        })
    } catch (error) {
        return sendDatabaseError(res, 'Failed to retrieve overtime requests', error)
    }
}

export const getOvertimeRequests = async (req, res) => {
    try {
        const conditions = [
            "r.request_type = 'OVERTIME'",
            "employee_user.role = 'EMPLOYEE'",
        ]
        const params = []
        if (req.validated.query.status) {
            conditions.push('r.status = ?')
            params.push(req.validated.query.status)
        }
        const [requests] = await pool.execute(
            `${requestSelect}
             WHERE ${conditions.join(' AND ')}
             ORDER BY r.created_at DESC, r.request_id DESC`,
            params,
        )
        return res.json({
            success: true,
            data: requests.map((request) => {
                const {
                    employee_user_id: employeeUserId,
                    ...publicRequest
                } = request
                return {
                    ...publicRequest,
                    is_self_review: employeeUserId === req.user.user_id,
                }
            }),
        })
    } catch (error) {
        return sendDatabaseError(
            res,
            'Failed to retrieve store overtime requests',
            error,
        )
    }
}

export const getApprovedOvertimeRecords = async (req, res) => {
    try {
        const conditions = [
            "r.request_type = 'OVERTIME'",
            "r.status = 'APPROVED'",
            'r.confirmed_minutes IS NOT NULL',
        ]
        const params = []
        if (req.user.role === 'EMPLOYEE') {
            const employeeId = await getEmployeeId(pool, req.user.user_id)
            if (employeeId == null) {
                return res.status(404).json({
                    success: false,
                    message: 'Employee profile was not found',
                })
            }
            conditions.push('r.employee_id = ?')
            params.push(employeeId)
        } else {
            conditions.push("employee_user.role = 'EMPLOYEE'")
        }

        const [records] = await pool.execute(
            `SELECT r.request_id, r.employee_id, 'OVERTIME' AS request_type,
                    DATE_FORMAT(r.start_time, '%Y-%m-%d %H:%i:%s')
                        AS start_time,
                    DATE_FORMAT(r.end_time, '%Y-%m-%d %H:%i:%s')
                        AS end_time,
                    r.confirmed_minutes,
                    r.status AS approval_status,
                    r.reviewed_by AS approved_by,
                    DATE_FORMAT(r.reviewed_at, '%Y-%m-%d %H:%i:%s')
                        AS approved_at
             FROM requests r
             INNER JOIN employees e ON e.employee_id = r.employee_id
             INNER JOIN users employee_user ON employee_user.user_id = e.user_id
             WHERE ${conditions.join(' AND ')}
             ORDER BY r.start_time, r.request_id`,
            params,
        )
        return res.json({ success: true, data: records })
    } catch (error) {
        return sendDatabaseError(
            res,
            'Failed to retrieve approved overtime records',
            error,
        )
    }
}

const reviewOvertimeRequest = async (req, res, nextStatus) => {
    let connection
    let transactionStarted = false
    try {
        connection = await pool.getConnection()
        await connection.beginTransaction()
        transactionStarted = true

        const [requests] = await connection.execute(
            `SELECT r.request_id, r.employee_id, r.start_time, r.end_time,
                    r.reason, r.status, r.confirmed_minutes,
                    e.user_id AS employee_user_id, employee_user.role AS employee_role
             FROM requests r
             INNER JOIN employees e ON e.employee_id = r.employee_id
             INNER JOIN users employee_user
                 ON employee_user.user_id = e.user_id
             WHERE r.request_id = ?
               AND r.request_type = 'OVERTIME'
             FOR UPDATE`,
            [req.validated.params.request_id],
        )
        const request = requests[0]
        if (!request || request.employee_role !== 'EMPLOYEE') {
            await rollback(connection)
            transactionStarted = false
            return res.status(404).json({
                success: false,
                message: 'Overtime request was not found',
            })
        }
        if (request.employee_user_id === req.user.user_id) {
            await rollback(connection)
            transactionStarted = false
            return res.status(403).json({
                success: false,
                message: 'Managers cannot review their own overtime requests',
            })
        }
        if (request.status !== 'PENDING') {
            await rollback(connection)
            transactionStarted = false
            return res.status(409).json({
                success: false,
                message: 'Overtime request has already been processed',
            })
        }

        let confirmedMinutes = null
        if (nextStatus === 'APPROVED') {
            const start = parseUtcDateTime(request.start_time)
            const end = parseUtcDateTime(request.end_time)
            const submittedMinutes =
                start && end && end > start
                    ? Math.floor((end.getTime() - start.getTime()) / 60000)
                    : 0
            confirmedMinutes = req.validated.body.confirmed_minutes
            if (
                !Number.isSafeInteger(confirmedMinutes) ||
                confirmedMinutes < 1 ||
                confirmedMinutes > submittedMinutes
            ) {
                await rollback(connection)
                transactionStarted = false
                return res.status(400).json({
                    success: false,
                    message:
                        'Confirmed minutes must be between 1 and the submitted duration',
                })
            }
        }

        const [updateResult] = await connection.execute(
            `UPDATE requests
             SET status = ?, reviewed_by = ?, reviewed_at = UTC_TIMESTAMP(),
                 confirmed_minutes = ?
             WHERE request_id = ?
               AND request_type = 'OVERTIME'
               AND status = 'PENDING'`,
            [
                nextStatus,
                req.user.user_id,
                confirmedMinutes,
                request.request_id,
            ],
        )
        if (updateResult.affectedRows !== 1) {
            await rollback(connection)
            transactionStarted = false
            return res.status(409).json({
                success: false,
                message: 'Overtime request has already been processed',
            })
        }

        await writeActivity(connection, {
            userId: req.user.user_id,
            action: `OVERTIME_REQUEST_${nextStatus}`,
            requestId: request.request_id,
            oldValue: {
                request_id: request.request_id,
                employee_id: request.employee_id,
                request_type: 'OVERTIME',
                start_time: request.start_time,
                end_time: request.end_time,
                reason: request.reason,
                status: request.status,
                confirmed_minutes: request.confirmed_minutes,
            },
            newValue: {
                request_id: request.request_id,
                employee_id: request.employee_id,
                request_type: 'OVERTIME',
                status: nextStatus,
                reviewed_by: req.user.user_id,
                confirmed_minutes: confirmedMinutes,
            },
        })
        const reviewedRequest = await getRequestById(
            connection,
            request.request_id,
        )
        await connection.commit()
        transactionStarted = false
        return res.json({
            success: true,
            message: `Overtime request ${nextStatus.toLowerCase()}`,
            data: reviewedRequest,
        })
    } catch (error) {
        if (connection && transactionStarted) await rollback(connection)
        return sendDatabaseError(
            res,
            `Failed to ${nextStatus === 'APPROVED' ? 'approve' : 'reject'} overtime request`,
            error,
        )
    } finally {
        if (connection) connection.release()
    }
}

export const approveOvertimeRequest = (req, res) =>
    reviewOvertimeRequest(req, res, 'APPROVED')

export const rejectOvertimeRequest = (req, res) =>
    reviewOvertimeRequest(req, res, 'REJECTED')
