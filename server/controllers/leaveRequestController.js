import pool from '../config/db.js'

const leaveRequestSelect = `
    SELECT r.request_id, r.employee_id, 'LEAVE' AS request_type,
           DATE_FORMAT(r.start_time, '%Y-%m-%d') AS start_date,
           DATE_FORMAT(r.end_time, '%Y-%m-%d') AS end_date,
           r.reason, r.status, r.reviewed_by,
           DATE_FORMAT(r.reviewed_at, '%Y-%m-%d %H:%i:%s') AS reviewed_at,
           DATE_FORMAT(r.created_at, '%Y-%m-%d %H:%i:%s') AS created_at,
           e.full_name AS employee_name,
           reviewer.username AS reviewer_name
    FROM requests r
    INNER JOIN employees e ON e.employee_id = r.employee_id
    LEFT JOIN users reviewer ON reviewer.user_id = r.reviewed_by
`

const sendDatabaseError = (res, message, error) => {
    console.error(`${message}:`, error.message)
    return res.status(500).json({ success: false, message })
}

const getEmployeeId = async (userId) => {
    const [employees] = await pool.execute(
        `SELECT employee_id
         FROM employees
         WHERE user_id = ?
         LIMIT 1`,
        [userId],
    )
    return employees[0]?.employee_id
}

export const submitLeaveRequest = async (req, res) => {
    try {
        const employeeId = await getEmployeeId(req.user.user_id)
        if (!employeeId) {
            return res.status(404).json({
                success: false,
                message: 'Employee profile was not found',
            })
        }

        const { start_date: startDate, end_date: endDate, reason } =
            req.validated.body
        const [result] = await pool.execute(
            `INSERT INTO requests
                (employee_id, request_type, start_time, end_time, reason,
                 status, created_at)
             VALUES (?, 'LEAVE', ?, ?, ?, 'PENDING', UTC_TIMESTAMP())`,
            [
                employeeId,
                `${startDate} 00:00:00`,
                `${endDate} 23:59:59`,
                reason,
            ],
        )

        return res.status(201).json({
            success: true,
            data: {
                request_id: result.insertId,
                employee_id: employeeId,
                request_type: 'LEAVE',
                start_date: startDate,
                end_date: endDate,
                reason,
                status: 'PENDING',
                reviewed_by: null,
                reviewed_at: null,
            },
        })
    } catch (error) {
        return sendDatabaseError(res, 'Failed to submit leave request', error)
    }
}

export const getMyLeaveRequests = async (req, res) => {
    try {
        const employeeId = await getEmployeeId(req.user.user_id)
        if (!employeeId) {
            return res.status(404).json({
                success: false,
                message: 'Employee profile was not found',
            })
        }

        const { status } = req.validated.query
        const conditions = [
            "r.request_type = 'LEAVE'",
            'r.employee_id = ?',
        ]
        const params = [employeeId]
        if (status) {
            conditions.push('r.status = ?')
            params.push(status)
        }

        const [requests] = await pool.execute(
            `${leaveRequestSelect}
             WHERE ${conditions.join(' AND ')}
             ORDER BY r.created_at DESC, r.request_id DESC`,
            params,
        )
        return res.json({ success: true, data: requests })
    } catch (error) {
        return sendDatabaseError(res, 'Failed to retrieve leave requests', error)
    }
}

export const getLeaveRequests = async (req, res) => {
    try {
        const { status } = req.validated.query
        const conditions = [
            "r.request_type = 'LEAVE'",
            "employee_user.role = 'EMPLOYEE'",
        ]
        const params = []
        if (status) {
            conditions.push('r.status = ?')
            params.push(status)
        }

        const [requests] = await pool.execute(
            `${leaveRequestSelect}
             INNER JOIN users employee_user
                 ON employee_user.user_id = e.user_id
             WHERE ${conditions.join(' AND ')}
             ORDER BY r.created_at DESC, r.request_id DESC`,
            params,
        )
        return res.json({ success: true, data: requests })
    } catch (error) {
        return sendDatabaseError(
            res,
            'Failed to retrieve store leave requests',
            error,
        )
    }
}

const reviewLeaveRequest = async (req, res, nextStatus) => {
    let connection
    let transactionStarted = false
    try {
        connection = await pool.getConnection()
        await connection.beginTransaction()
        transactionStarted = true

        const [requests] = await connection.execute(
            `SELECT r.request_id, r.employee_id, r.start_time, r.end_time,
                    r.reason, r.status
             FROM requests r
             INNER JOIN employees e ON e.employee_id = r.employee_id
             INNER JOIN users employee_user
                 ON employee_user.user_id = e.user_id
             WHERE r.request_id = ?
               AND r.request_type = 'LEAVE'
               AND employee_user.role = 'EMPLOYEE'
             FOR UPDATE`,
            [req.validated.params.request_id],
        )
        const request = requests[0]
        if (!request) {
            await connection.rollback()
            transactionStarted = false
            return res.status(404).json({
                success: false,
                message: 'Leave request was not found',
            })
        }
        if (request.status !== 'PENDING') {
            await connection.rollback()
            transactionStarted = false
            return res.status(409).json({
                success: false,
                message: 'Leave request has already been processed',
            })
        }

        const [updateResult] = await connection.execute(
            `UPDATE requests
             SET status = ?, reviewed_by = ?, reviewed_at = UTC_TIMESTAMP()
             WHERE request_id = ?
               AND request_type = 'LEAVE'
               AND status = 'PENDING'`,
            [nextStatus, req.user.user_id, request.request_id],
        )
        if (updateResult.affectedRows !== 1) {
            await connection.rollback()
            transactionStarted = false
            return res.status(409).json({
                success: false,
                message: 'Leave request has already been processed',
            })
        }

        const action = `LEAVE_REQUEST_${nextStatus}`
        const oldValue = JSON.stringify({
            request_id: request.request_id,
            employee_id: request.employee_id,
            request_type: 'LEAVE',
            start_time: request.start_time,
            end_time: request.end_time,
            reason: request.reason,
            status: request.status,
        })
        const newValue = JSON.stringify({
            request_id: request.request_id,
            employee_id: request.employee_id,
            request_type: 'LEAVE',
            status: nextStatus,
            reviewed_by: req.user.user_id,
        })
        await connection.execute(
            `INSERT INTO activity_logs
                (user_id, action, entity_type, entity_id, old_value, new_value,
                 created_at)
             VALUES (?, ?, 'REQUEST', ?, ?, ?, UTC_TIMESTAMP())`,
            [
                req.user.user_id,
                action,
                request.request_id,
                oldValue,
                newValue,
            ],
        )

        await connection.commit()
        transactionStarted = false
        return res.json({
            success: true,
            message: `Leave request ${nextStatus.toLowerCase()}`,
            data: {
                request_id: request.request_id,
                status: nextStatus,
                reviewed_by: req.user.user_id,
            },
        })
    } catch (error) {
        if (connection && transactionStarted) {
            try {
                await connection.rollback()
            } catch (rollbackError) {
                console.error('Failed to roll back leave review:', rollbackError.message)
            }
        }
        return sendDatabaseError(
            res,
            `Failed to ${
                nextStatus === 'APPROVED' ? 'approve' : 'reject'
            } leave request`,
            error,
        )
    } finally {
        if (connection) connection.release()
    }
}

export const approveLeaveRequest = (req, res) =>
    reviewLeaveRequest(req, res, 'APPROVED')

export const rejectLeaveRequest = (req, res) =>
    reviewLeaveRequest(req, res, 'REJECTED')
