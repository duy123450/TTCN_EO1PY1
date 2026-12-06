import pool from '../config/db.js'
import { hasOverlappingAssignedShift } from '../services/overtimeSchedule.js'
import {
    parseUtcDateTime,
    parseVietnamLocalDateTime,
    toUtcIsoDateTime,
    toVietnamLocalMysqlDateTime,
} from '../utils/overtimeTime.js'

const employeeAccountFilter = `employee_id IN (
    SELECT e.employee_id
    FROM employees e
    INNER JOIN users u ON u.user_id = e.user_id
    WHERE u.role = 'EMPLOYEE'
)`

const attendanceFields = `
    attendance_id, employee_id, shift_id, check_in, check_out,
    working_minutes, attendance_status, note
`

const sendDatabaseError = (res, message, error) => {
    console.error(`${message}:`, error.message)
    return res.status(500).json({ success: false, message })
}

const rollback = async (connection) => {
    try {
        await connection.rollback()
    } catch (error) {
        console.error('Attendance transaction rollback error:', error.message)
    }
}

const resolveEmployeeId = async (database, userId, lock = false) => {
    const lockClause = lock ? 'FOR UPDATE' : ''
    const [employees] = await database.execute(
        `SELECT e.employee_id
         FROM users u
         INNER JOIN employees e ON e.user_id = u.user_id
         WHERE u.user_id = ?
         LIMIT 1
         ${lockClause}`,
        [userId],
    )

    return employees[0]?.employee_id ?? null
}

const getAttendanceById = async (connection, attendanceId) => {
    const [records] = await connection.execute(
        `SELECT ${attendanceFields}
         FROM attendance
         WHERE attendance_id = ?`,
        [attendanceId],
    )

    return records[0] ?? null
}

const toUtcMysqlDateTime = (value) => {
    const date = value instanceof Date ? value : new Date(value)
    if (Number.isNaN(date.getTime())) return null
    return date.toISOString().slice(0, 19).replace('T', ' ')
}

const fromDatabaseDateTime = (value) => {
    if (value instanceof Date) return value
    if (typeof value !== 'string') return null
    const date = new Date(
        value.includes('T') ? value : `${value.replace(' ', 'T')}Z`,
    )
    return Number.isNaN(date.getTime()) ? null : date
}

const vietnamDateToUtcInterval = (startDate, endDate) => {
    const start = new Date(`${startDate}T00:00:00+07:00`)
    const endDateKey = endDate ?? startDate
    const end = new Date(`${endDateKey}T00:00:00+07:00`)
    end.setUTCDate(end.getUTCDate() + 1)
    return {
        start: toUtcMysqlDateTime(start),
        end: toUtcMysqlDateTime(end),
    }
}

const correctionSelectFields = `
    r.request_id, r.employee_id, r.request_type, r.attendance_id,
    r.start_time, r.end_time, r.proposed_check_in, r.proposed_check_out,
    r.reason, r.rejection_reason, r.status, r.reviewed_by, r.reviewed_at,
    r.created_at,
    e.full_name AS employee_name,
    u.username AS reviewer_name,
    a.shift_id, a.check_in AS original_check_in, a.check_out AS original_check_out,
    a.working_minutes AS original_working_minutes,
    a.attendance_status AS original_attendance_status
`

const isOpenAttendanceSignal = (error) =>
    (error?.code === 'ER_SIGNAL_EXCEPTION' || error?.errno === 1644) &&
    error?.sqlMessage?.includes(
        'Employee already has an open attendance record',
    )

const checkIn = async (req, res) => {
    const { shift_id: shiftId } = req.validated.body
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

        const [shifts] = await connection.execute(
            `SELECT shift_id, employee_id, shift_status
             FROM shifts
             WHERE shift_id = ?
             FOR UPDATE`,
            [shiftId],
        )
        const shift = shifts[0]
        if (!shift || shift.employee_id !== employeeId) {
            await rollback(connection)
            transactionStarted = false
            return res.status(404).json({
                success: false,
                message: 'Shift not found',
            })
        }
        if (shift.shift_status !== 'PUBLISHED') {
            await rollback(connection)
            transactionStarted = false
            return res.status(409).json({
                success: false,
                message: 'Check-in requires a published shift',
            })
        }

        const [openRecords] = await connection.execute(
            `SELECT attendance_id
             FROM attendance
             WHERE employee_id = ? AND check_out IS NULL
             LIMIT 1
             FOR UPDATE`,
            [employeeId],
        )
        if (openRecords.length > 0) {
            await rollback(connection)
            transactionStarted = false
            return res.status(409).json({
                success: false,
                message: 'You already have an open attendance session',
            })
        }

        const [insertResult] = await connection.execute(
            `INSERT INTO attendance
                (employee_id, shift_id, check_in, attendance_status)
             VALUES (?, ?, UTC_TIMESTAMP(), 'INCOMPLETE')`,
            [employeeId, shiftId],
        )
        const attendance = await getAttendanceById(
            connection,
            insertResult.insertId,
        )

        await connection.commit()
        transactionStarted = false

        return res.status(201).json({ success: true, data: attendance })
    } catch (error) {
        if (connection && transactionStarted) {
            await rollback(connection)
        }
        if (isOpenAttendanceSignal(error)) {
            return res.status(409).json({
                success: false,
                message: 'You already have an open attendance session',
            })
        }
        return sendDatabaseError(res, 'Failed to record attendance check-in', error)
    } finally {
        if (connection) {
            connection.release()
        }
    }
}

const checkOut = async (req, res) => {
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

        const [openRecords] = await connection.execute(
            `SELECT attendance_id, check_in, shift_id
             FROM attendance
             WHERE employee_id = ? AND check_out IS NULL
             ORDER BY attendance_id DESC
             LIMIT 1
             FOR UPDATE`,
            [employeeId],
        )
        const openRecord = openRecords[0]
        if (!openRecord) {
            await rollback(connection)
            transactionStarted = false
            return res.status(409).json({
                success: false,
                message: 'There is no open attendance session to check out',
            })
        }

        const [updateResult] = await connection.execute(
            `UPDATE attendance
             SET check_out = UTC_TIMESTAMP(),
                 working_minutes = FLOOR(
                     TIMESTAMPDIFF(SECOND, check_in, UTC_TIMESTAMP()) / 60
                 ),
                 attendance_status = 'VALID'
             WHERE attendance_id = ?
               AND check_out IS NULL
               AND check_in < UTC_TIMESTAMP()`,
            [openRecord.attendance_id],
        )
        if (updateResult.affectedRows !== 1) {
            await rollback(connection)
            transactionStarted = false
            return res.status(409).json({
                success: false,
                message: 'Check-out time must be later than check-in',
            })
        }

        const attendance = await getAttendanceById(
            connection,
            openRecord.attendance_id,
        )
        let overtimeSuggestion = null
        if (openRecord.shift_id != null) {
            try {
                const [shifts] = await connection.execute(
                    `SELECT DATE_FORMAT(work_date, '%Y-%m-%d') AS work_date,
                            TIME_FORMAT(end_time, '%H:%i:%s') AS end_time
                     FROM shifts
                     WHERE shift_id = ?`,
                    [openRecord.shift_id],
                )
                const shift = shifts[0]
                const shiftEnd = shift
                    ? parseVietnamLocalDateTime(
                        `${shift.work_date}T${shift.end_time}`,
                    )
                    : null
                const checkOutAt = parseUtcDateTime(attendance?.check_out)
                if (
                    shiftEnd &&
                    checkOutAt &&
                    checkOutAt > shiftEnd &&
                    Math.floor(
                        (checkOutAt.getTime() - shiftEnd.getTime()) / 60000,
                    ) > 0
                ) {
                    const localStart =
                        toVietnamLocalMysqlDateTime(shiftEnd)
                    const localEnd =
                        toVietnamLocalMysqlDateTime(checkOutAt)
                    const overlapsShift = await hasOverlappingAssignedShift(
                        connection,
                        employeeId,
                        localStart,
                        localEnd,
                    )
                    if (!overlapsShift) {
                        overtimeSuggestion = {
                            start_time: toUtcIsoDateTime(shiftEnd),
                            end_time: toUtcIsoDateTime(checkOutAt),
                        }
                    }
                }
            } catch (error) {
                console.error(
                    'Potential overtime detection failed after check-out:',
                    error.message,
                )
            }
        }
        await connection.commit()
        transactionStarted = false

        return res.json({
            success: true,
            data: attendance,
            overtime_suggestion: overtimeSuggestion,
        })
    } catch (error) {
        if (connection && transactionStarted) {
            await rollback(connection)
        }
        return sendDatabaseError(res, 'Failed to record attendance check-out', error)
    } finally {
        if (connection) {
            connection.release()
        }
    }
}

const getAttendance = async (req, res) => {
    const {
        start_date: startDate,
        end_date: endDate,
        employee_id: employeeIdFilter,
    } = req.validated.query
    const conditions = []
    const params = []

    try {
        if (req.user.role === 'EMPLOYEE') {
            const employeeId = await resolveEmployeeId(pool, req.user.user_id)
            if (employeeId == null) {
                return res.status(404).json({
                    success: false,
                    message: 'Employee record not found',
                })
            }
            conditions.push('employee_id = ?')
            params.push(employeeId)
        } else {
            conditions.push(employeeAccountFilter)
            if (employeeIdFilter !== undefined) {
                conditions.push('employee_id = ?')
                params.push(employeeIdFilter)
            }
        }

        if (startDate !== undefined || endDate !== undefined) {
            const effectiveStart = startDate ?? endDate
            const effectiveEnd = endDate ?? startDate
            const utcRange = vietnamDateToUtcInterval(effectiveStart, effectiveEnd)
            conditions.push('check_in >= ?')
            conditions.push('check_in < ?')
            params.push(utcRange.start, utcRange.end)
        }

        const whereClause =
            conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : ''
        const [records] = await pool.execute(
            `SELECT ${attendanceFields}
             FROM attendance
             ${whereClause}
             ORDER BY check_in DESC, attendance_id DESC`,
            params,
        )

        return res.json({ success: true, data: records })
    } catch (error) {
        return sendDatabaseError(res, 'Failed to retrieve attendance', error)
    }
}

const correctionBaseQuery = `
    SELECT ${correctionSelectFields}
    FROM requests r
    INNER JOIN employees e ON e.employee_id = r.employee_id
    LEFT JOIN users u ON u.user_id = r.reviewed_by
    LEFT JOIN attendance a ON a.attendance_id = r.attendance_id
`

const isPendingCorrectionSignal = (error) =>
    (error?.code === 'ER_SIGNAL_EXCEPTION' || error?.errno === 1644) &&
    error?.sqlMessage?.includes(
        'already has a pending correction request',
    )

const submitCorrection = async (req, res) => {
    const {
        attendance_id: attendanceId,
        check_in: proposedCheckIn,
        check_out: proposedCheckOut,
        reason,
    } = req.validated.body
    if (proposedCheckIn === undefined && proposedCheckOut === undefined) {
        return res.status(400).json({
            success: false,
            message: 'At least one proposed timestamp is required',
        })
    }
    let connection
    let transactionStarted = false

    try {
        connection = await pool.getConnection()
        await connection.beginTransaction()
        transactionStarted = true

        const employeeId = await resolveEmployeeId(connection, req.user.user_id, true)
        if (employeeId == null) {
            await rollback(connection)
            transactionStarted = false
            return res.status(404).json({
                success: false,
                message: 'Employee record not found',
            })
        }

        const [attendanceRows] = await connection.execute(
            `SELECT attendance_id, employee_id, check_in, check_out
             FROM attendance
             WHERE attendance_id = ? AND employee_id = ?
             LIMIT 1
             FOR UPDATE`,
            [attendanceId, employeeId],
        )
        const attendance = attendanceRows[0]
        if (!attendance) {
            await rollback(connection)
            transactionStarted = false
            return res.status(404).json({
                success: false,
                message: 'Attendance record not found',
            })
        }

        const proposedCheckInDate = proposedCheckIn
            ? fromDatabaseDateTime(proposedCheckIn)
            : null
        const proposedCheckOutDate = proposedCheckOut
            ? fromDatabaseDateTime(proposedCheckOut)
            : null

        if (
            (proposedCheckIn && !proposedCheckInDate) ||
            (proposedCheckOut && !proposedCheckOutDate)
        ) {
            await rollback(connection)
            transactionStarted = false
            return res.status(400).json({
                success: false,
                message: 'Invalid proposed attendance timestamps',
            })
        }

        const originalCheckIn = fromDatabaseDateTime(attendance.check_in)
        const originalCheckOut = fromDatabaseDateTime(attendance.check_out)
        const finalCheckIn = proposedCheckInDate ?? originalCheckIn
        const finalCheckOut = proposedCheckOutDate ?? originalCheckOut

        if (!finalCheckIn) {
            await rollback(connection)
            transactionStarted = false
            return res.status(400).json({
                success: false,
                message: 'The attendance record has no valid check-in time',
            })
        }
        if (finalCheckOut && finalCheckOut <= finalCheckIn) {
            await rollback(connection)
            transactionStarted = false
            return res.status(400).json({
                success: false,
                message: 'Check-out time must be later than check-in',
            })
        }

        const [pendingRows] = await connection.execute(
            `SELECT request_id
             FROM requests
             WHERE attendance_id = ?
               AND request_type = 'ATTENDANCE_CORRECTION'
               AND status = 'PENDING'
             LIMIT 1
             FOR UPDATE`,
            [attendanceId],
        )
        if (pendingRows.length > 0) {
            await rollback(connection)
            transactionStarted = false
            return res.status(409).json({
                success: false,
                message: 'Attendance record already has a pending correction request',
            })
        }

        const [insertResult] = await connection.execute(
            `INSERT INTO requests
                (employee_id, request_type, attendance_id, start_time, end_time,
                 proposed_check_in, proposed_check_out, reason, status, created_at)
             VALUES (?, 'ATTENDANCE_CORRECTION', ?, ?, ?, ?, ?, ?, 'PENDING', UTC_TIMESTAMP())`,
            [
                employeeId,
                attendanceId,
                toUtcMysqlDateTime(finalCheckIn),
                finalCheckOut ? toUtcMysqlDateTime(finalCheckOut) : null,
                proposedCheckIn ? toUtcMysqlDateTime(proposedCheckInDate) : null,
                proposedCheckOut ? toUtcMysqlDateTime(proposedCheckOutDate) : null,
                reason,
            ],
        )

        await connection.commit()
        transactionStarted = false

        const [requestRows] = await pool.execute(
            `${correctionBaseQuery} WHERE r.request_id = ?`,
            [insertResult.insertId],
        )
        return res.status(201).json({
            success: true,
            data: requestRows[0] ?? { request_id: insertResult.insertId },
        })
    } catch (error) {
        if (connection && transactionStarted) await rollback(connection)
        if (isPendingCorrectionSignal(error)) {
            return res.status(409).json({
                success: false,
                message: 'Attendance record already has a pending correction request',
            })
        }
        return sendDatabaseError(res, 'Failed to submit attendance correction', error)
    } finally {
        if (connection) connection.release()
    }
}

const getMyCorrections = async (req, res) => {
    try {
        const employeeId = await resolveEmployeeId(pool, req.user.user_id)
        if (employeeId == null) {
            return res.status(404).json({
                success: false,
                message: 'Employee record not found',
            })
        }
        const status = req.validated.query.status
        const conditions = [
            'r.employee_id = ?',
            "r.request_type = 'ATTENDANCE_CORRECTION'",
        ]
        const params = [employeeId]
        if (status) {
            conditions.push('r.status = ?')
            params.push(status)
        }
        const [records] = await pool.execute(
            `${correctionBaseQuery} WHERE ${conditions.join(' AND ')}
             ORDER BY r.created_at DESC, r.request_id DESC`,
            params,
        )
        return res.json({ success: true, data: records })
    } catch (error) {
        return sendDatabaseError(res, 'Failed to retrieve correction requests', error)
    }
}

const getCorrectionRequests = async (req, res) => {
    try {
        const status = req.validated.query.status
        const conditions = ["r.request_type = 'ATTENDANCE_CORRECTION'"]
        const params = []
        if (status) {
            conditions.push('r.status = ?')
            params.push(status)
        }
        const [records] = await pool.execute(
            `${correctionBaseQuery} WHERE ${conditions.join(' AND ')}
             ORDER BY r.created_at DESC, r.request_id DESC`,
            params,
        )
        const reviewerEmployeeId = await resolveEmployeeId(pool, req.user.user_id)
        const data = records.map((record) => ({
            ...record,
            is_self_review:
                reviewerEmployeeId != null &&
                reviewerEmployeeId === record.employee_id,
        }))
        return res.json({ success: true, data })
    } catch (error) {
        return sendDatabaseError(res, 'Failed to retrieve correction requests', error)
    }
}

const getCorrectionDetail = async (req, res) => {
    try {
        const correctionId = req.validated.params.correction_id
        const conditions = [
            'r.request_id = ?',
            "r.request_type = 'ATTENDANCE_CORRECTION'",
        ]
        const params = [correctionId]

        if (req.user.role === 'EMPLOYEE') {
            const employeeId = await resolveEmployeeId(pool, req.user.user_id)
            if (employeeId == null) {
                return res.status(404).json({
                    success: false,
                    message: 'Employee record not found',
                })
            }
            conditions.push('r.employee_id = ?')
            params.push(employeeId)
        }

        const [records] = await pool.execute(
            `${correctionBaseQuery} WHERE ${conditions.join(' AND ')} LIMIT 1`,
            params,
        )
        if (records.length === 0) {
            return res.status(404).json({
                success: false,
                message: 'Correction request not found',
            })
        }
        return res.json({ success: true, data: records[0] })
    } catch (error) {
        return sendDatabaseError(res, 'Failed to retrieve correction request', error)
    }
}

const getCorrectionAudit = async (req, res) => {
    try {
        const [records] = await pool.execute(`
            SELECT l.log_id, l.user_id, l.action, l.entity_type, l.entity_id,
                   l.old_value, l.new_value, l.created_at,
                   u.username AS reviewer_name,
                   e.employee_id, e.full_name AS employee_name
            FROM activity_logs l
            LEFT JOIN users u ON u.user_id = l.user_id
            LEFT JOIN attendance a ON a.attendance_id = l.entity_id
            LEFT JOIN employees e ON e.employee_id = a.employee_id
            WHERE l.entity_type = 'ATTENDANCE'
              AND l.action IN (
                  'ATTENDANCE_CORRECTION_APPROVED',
                  'ATTENDANCE_CORRECTION_REJECTED'
              )
            ORDER BY l.created_at DESC, l.log_id DESC
        `)
        return res.json({ success: true, data: records })
    } catch (error) {
        return sendDatabaseError(res, 'Failed to retrieve correction audit history', error)
    }
}

const lockAndValidateReview = async (connection, req, correctionId) => {
    const [requestRows] = await connection.execute(
        `SELECT request_id, employee_id, attendance_id, proposed_check_in,
                proposed_check_out, reason, status, reviewed_by
         FROM requests
         WHERE request_id = ?
           AND request_type = 'ATTENDANCE_CORRECTION'
         LIMIT 1
         FOR UPDATE`,
        [correctionId],
    )
    const correction = requestRows[0]
    if (!correction) return { status: 404, message: 'Correction request not found' }
    if (correction.status !== 'PENDING') {
        return { status: 409, message: 'This correction request is no longer pending' }
    }

    const reviewerEmployeeId = await resolveEmployeeId(connection, req.user.user_id)
    if (reviewerEmployeeId != null && reviewerEmployeeId === correction.employee_id) {
        return { status: 403, message: 'You cannot review your own correction request' }
    }
    return { correction }
}

const approveCorrection = async (req, res) => {
    const correctionId = req.validated.params.correction_id
    let connection
    let transactionStarted = false

    try {
        connection = await pool.getConnection()
        await connection.beginTransaction()
        transactionStarted = true

        const validation = await lockAndValidateReview(connection, req, correctionId)
        if (validation.status) {
            await rollback(connection)
            transactionStarted = false
            return res.status(validation.status).json({
                success: false,
                message: validation.message,
            })
        }
        const correction = validation.correction

        const [attendanceRows] = await connection.execute(
            `SELECT attendance_id, employee_id, check_in, check_out,
                    working_minutes, attendance_status, note, shift_id
             FROM attendance
             WHERE attendance_id = ?
               AND employee_id = ?
             LIMIT 1
             FOR UPDATE`,
            [correction.attendance_id, correction.employee_id],
        )
        const attendance = attendanceRows[0]
        if (!attendance) {
            await rollback(connection)
            transactionStarted = false
            return res.status(404).json({
                success: false,
                message: 'Linked attendance record not found',
            })
        }

        const originalCheckIn = fromDatabaseDateTime(attendance.check_in)
        const originalCheckOut = fromDatabaseDateTime(attendance.check_out)
        const proposedCheckIn = fromDatabaseDateTime(correction.proposed_check_in)
        const proposedCheckOut = fromDatabaseDateTime(correction.proposed_check_out)
        if (
            (correction.proposed_check_in && !proposedCheckIn) ||
            (correction.proposed_check_out && !proposedCheckOut)
        ) {
            await rollback(connection)
            transactionStarted = false
            return res.status(409).json({
                success: false,
                message: 'The correction contains invalid attendance timestamps',
            })
        }
        const finalCheckIn = proposedCheckIn ?? originalCheckIn
        const finalCheckOut = proposedCheckOut ?? originalCheckOut

        if (
            !finalCheckIn ||
            (finalCheckOut && finalCheckOut <= finalCheckIn)
        ) {
            await rollback(connection)
            transactionStarted = false
            return res.status(409).json({
                success: false,
                message: 'The correction would produce invalid attendance times',
            })
        }

        const workingMinutes = finalCheckOut
            ? Math.floor((finalCheckOut - finalCheckIn) / 60000)
            : null
        await connection.execute(
            `UPDATE attendance
             SET check_in = ?, check_out = ?, working_minutes = ?,
                 attendance_status = 'CORRECTED'
             WHERE attendance_id = ?`,
            [
                toUtcMysqlDateTime(finalCheckIn),
                finalCheckOut ? toUtcMysqlDateTime(finalCheckOut) : null,
                workingMinutes,
                attendance.attendance_id,
            ],
        )

        await connection.execute(
            `UPDATE requests
             SET status = 'APPROVED', reviewed_by = ?, reviewed_at = UTC_TIMESTAMP()
             WHERE request_id = ? AND status = 'PENDING'`,
            [req.user.user_id, correctionId],
        )

        await connection.execute(
            `INSERT INTO activity_logs
                (user_id, action, entity_type, entity_id, old_value, new_value, created_at)
             VALUES (?, 'ATTENDANCE_CORRECTION_APPROVED', 'ATTENDANCE', ?, ?, ?, UTC_TIMESTAMP())`,
            [
                req.user.user_id,
                attendance.attendance_id,
                JSON.stringify({
                    request_id: correctionId,
                    employee_id: correction.employee_id,
                    check_in: toUtcMysqlDateTime(originalCheckIn),
                    check_out: originalCheckOut ? toUtcMysqlDateTime(originalCheckOut) : null,
                    working_minutes: attendance.working_minutes,
                    attendance_status: attendance.attendance_status,
                }),
                JSON.stringify({
                    request_id: correctionId,
                    employee_id: correction.employee_id,
                    check_in: toUtcMysqlDateTime(finalCheckIn),
                    check_out: finalCheckOut ? toUtcMysqlDateTime(finalCheckOut) : null,
                    working_minutes: workingMinutes,
                    attendance_status: 'CORRECTED',
                    reason: correction.reason,
                }),
            ],
        )

        await connection.commit()
        transactionStarted = false

        return res.json({ success: true, message: 'Correction request approved' })
    } catch (error) {
        if (connection && transactionStarted) await rollback(connection)
        return sendDatabaseError(res, 'Failed to approve attendance correction', error)
    } finally {
        if (connection) connection.release()
    }
}

const rejectCorrection = async (req, res) => {
    const correctionId = req.validated.params.correction_id
    const { reason: rejectionReason } = req.validated.body
    let connection
    let transactionStarted = false

    try {
        connection = await pool.getConnection()
        await connection.beginTransaction()
        transactionStarted = true

        const validation = await lockAndValidateReview(connection, req, correctionId)
        if (validation.status) {
            await rollback(connection)
            transactionStarted = false
            return res.status(validation.status).json({
                success: false,
                message: validation.message,
            })
        }
        const correction = validation.correction

        const [attendanceRows] = await connection.execute(
            `SELECT attendance_id, check_in, check_out, working_minutes,
                    attendance_status
             FROM attendance
             WHERE attendance_id = ?
             LIMIT 1
             FOR UPDATE`,
            [correction.attendance_id],
        )
        const attendance = attendanceRows[0]

        await connection.execute(
            `UPDATE requests
             SET status = 'REJECTED', reviewed_by = ?, reviewed_at = UTC_TIMESTAMP(),
                 rejection_reason = ?
             WHERE request_id = ? AND status = 'PENDING'`,
            [req.user.user_id, rejectionReason, correctionId],
        )

        await connection.execute(
            `INSERT INTO activity_logs
                (user_id, action, entity_type, entity_id, old_value, new_value, created_at)
             VALUES (?, 'ATTENDANCE_CORRECTION_REJECTED', 'ATTENDANCE', ?, ?, ?, UTC_TIMESTAMP())`,
            [
                req.user.user_id,
                correction.attendance_id,
                JSON.stringify({
                    request_id: correctionId,
                    employee_id: correction.employee_id,
                    attendance: attendance
                        ? {
                            check_in: toUtcMysqlDateTime(attendance.check_in),
                            check_out: toUtcMysqlDateTime(attendance.check_out),
                            working_minutes: attendance.working_minutes,
                            attendance_status: attendance.attendance_status,
                        }
                        : null,
                }),
                JSON.stringify({
                    request_id: correctionId,
                    employee_id: correction.employee_id,
                    status: 'REJECTED',
                    rejection_reason: rejectionReason,
                    reason: correction.reason,
                }),
            ],
        )

        await connection.commit()
        transactionStarted = false

        return res.json({ success: true, message: 'Correction request rejected' })
    } catch (error) {
        if (connection && transactionStarted) await rollback(connection)
        return sendDatabaseError(res, 'Failed to reject attendance correction', error)
    } finally {
        if (connection) connection.release()
    }
}

export {
    checkIn,
    checkOut,
    getAttendance,
    submitCorrection,
    getMyCorrections,
    getCorrectionRequests,
    getCorrectionDetail,
    approveCorrection,
    rejectCorrection,
    getCorrectionAudit,
}
