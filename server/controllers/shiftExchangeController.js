import pool from '../config/db.js'

const exchangeSelect = `
    SELECT ss.switch_id, ss.shift_id, ss.requester_id, ss.replacement_id,
           DATE_FORMAT(s.work_date, '%Y-%m-%d') AS work_date,
           DATE_FORMAT(ss.start_time, '%H:%i') AS requested_start_time,
           DATE_FORMAT(ss.end_time, '%H:%i') AS requested_end_time,
           DATE_FORMAT(ss.replacement_start_time, '%H:%i')
               AS replacement_start_time,
           DATE_FORMAT(ss.replacement_end_time, '%H:%i')
               AS replacement_end_time,
           ss.status,
           (ss.requester_confirmed_at IS NOT NULL) AS requester_confirmed,
           (ss.replacement_confirmed_at IS NOT NULL) AS replacement_confirmed,
           (ss.requester_id = ?) AS is_requester,
           (ss.replacement_id = ?) AS is_replacement,
           requester.full_name AS requester_name,
           replacement.full_name AS replacement_name
    FROM shift_switches ss
    INNER JOIN shifts s ON s.shift_id = ss.shift_id
    INNER JOIN employees requester ON requester.employee_id = ss.requester_id
    INNER JOIN users requester_user ON requester_user.user_id = requester.user_id
    LEFT JOIN employees replacement
        ON replacement.employee_id = ss.replacement_id
    LEFT JOIN users replacement_user ON replacement_user.user_id = replacement.user_id
`

const normalizeTime = (value) => {
    if (typeof value !== 'string') return null
    const match = value.match(/^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/)
    if (!match) return null
    return `${match[1]}:${match[2]}:${match[3] ?? '00'}`
}

const dateTimeFor = (date, time) => `${date} ${time}`

const sendDatabaseError = (res, message, error) => {
    console.error(`${message}:`, error.message)
    return res.status(500).json({ success: false, message })
}

const rollback = async (connection) => {
    try {
        await connection.rollback()
    } catch (error) {
        console.error('Shift exchange transaction rollback error:', error.message)
    }
}

const isPublishedValue = (value) =>
    value === true || value === 1 || value === '1'

const getEmployeeByUser = async (database, userId, lock = false) => {
    const [employees] = await database.execute(
        `SELECT e.employee_id, e.user_id, u.role AS user_role,
                e.employment_status, u.account_status
         FROM employees e
         INNER JOIN users u ON u.user_id = e.user_id
         WHERE u.user_id = ? AND u.role = 'EMPLOYEE'
         LIMIT 1
         ${lock ? 'FOR UPDATE' : ''}`,
        [userId],
    )
    return employees[0] ?? null
}

const getEmployeesForUpdate = async (connection, employeeIds) => {
    const sortedIds = [...new Set(employeeIds)].sort((left, right) => left - right)
    const placeholders = sortedIds.map(() => '?').join(', ')
    const [employees] = await connection.execute(
        `SELECT e.employee_id, e.user_id, u.role AS user_role
         FROM employees e
         INNER JOIN users u ON u.user_id = e.user_id
         WHERE e.employee_id IN (${placeholders})
         ORDER BY e.employee_id
         FOR UPDATE`,
        sortedIds,
    )
    return employees
}

const getShiftForUpdate = async (connection, shiftId) => {
    const [shifts] = await connection.execute(
        `SELECT shift_id, employee_id,
                DATE_FORMAT(work_date, '%Y-%m-%d') AS work_date,
                TIME_FORMAT(start_time, '%H:%i:%s') AS start_time,
                TIME_FORMAT(end_time, '%H:%i:%s') AS end_time,
                shift_status
         FROM shifts
         WHERE shift_id = ?
         FOR UPDATE`,
        [shiftId],
    )
    return shifts[0] ?? null
}

const isWeekPublished = async (connection, workDate) => {
    const [weeks] = await connection.execute(
        `SELECT is_published
         FROM weekly_schedules
         WHERE week_start = DATE_SUB(?, INTERVAL WEEKDAY(?) DAY)`,
        [workDate, workDate],
    )
    return isPublishedValue(weeks[0]?.is_published)
}

const getExchangeForUpdate = async (connection, switchId) => {
    const [switches] = await connection.execute(
        `SELECT switch_id, shift_id, requester_id, replacement_id,
                DATE_FORMAT(start_time, '%Y-%m-%d %H:%i:%s')
                    AS requested_start_at,
                DATE_FORMAT(end_time, '%Y-%m-%d %H:%i:%s')
                    AS requested_end_at,
                DATE_FORMAT(replacement_start_time, '%Y-%m-%d %H:%i:%s')
                    AS replacement_start_at,
                DATE_FORMAT(replacement_end_time, '%Y-%m-%d %H:%i:%s')
                    AS replacement_end_at,
                TIME_FORMAT(original_start_time, '%H:%i:%s')
                    AS original_start_time,
                TIME_FORMAT(original_end_time, '%H:%i:%s')
                    AS original_end_time,
                requester_confirmed_at, replacement_confirmed_at, status
         FROM shift_switches
         WHERE switch_id = ?
         FOR UPDATE`,
        [switchId],
    )
    return switches[0] ?? null
}

const getExchangeForResponse = async (database, switchId, employeeId) => {
    const [switches] = await database.execute(
        `${exchangeSelect}
         WHERE ss.switch_id = ?
           AND requester_user.role = 'EMPLOYEE'
           AND (
               replacement_user.role = 'EMPLOYEE'
               OR ss.replacement_id IS NULL
           )`,
        [employeeId, employeeId, switchId],
    )
    const exchange = switches[0]
    if (!exchange) return null
    return {
        ...exchange,
        requester_confirmed: Boolean(exchange.requester_confirmed),
        replacement_confirmed: Boolean(exchange.replacement_confirmed),
        is_requester: Boolean(exchange.is_requester),
        is_replacement: Boolean(exchange.is_replacement),
    }
}

const isSourceShiftCurrent = async (connection, exchange, shift) => {
    const requestedStart = normalizeTime(exchange.requested_start_at.slice(11))
    const requestedEnd = normalizeTime(exchange.requested_end_at.slice(11))
    if (
        !shift ||
        shift.shift_status !== 'PUBLISHED' ||
        shift.employee_id !== exchange.requester_id ||
        shift.work_date !== exchange.requested_start_at.slice(0, 10) ||
        shift.work_date !== exchange.requested_end_at.slice(0, 10) ||
        normalizeTime(shift.start_time) !==
            normalizeTime(exchange.original_start_time) ||
        normalizeTime(shift.end_time) !==
            normalizeTime(exchange.original_end_time)
    ) {
        return false
    }
    if (
        !requestedStart ||
        !requestedEnd ||
        requestedStart < normalizeTime(shift.start_time) ||
        requestedEnd > normalizeTime(shift.end_time)
    ) {
        return false
    }

    return isWeekPublished(connection, shift.work_date)
}

const writeActivity = async (
    connection,
    { userId, action, switchId, oldValue, newValue },
) => {
    await connection.execute(
        `INSERT INTO activity_logs
            (user_id, action, entity_type, entity_id, old_value, new_value,
             created_at)
         VALUES (?, ?, 'SHIFT_SWITCH', ?, ?, ?, UTC_TIMESTAMP())`,
        [
            userId,
            action,
            switchId,
            oldValue == null ? null : JSON.stringify(oldValue),
            JSON.stringify(newValue),
        ],
    )
}

const markExchangeCancelled = async (
    connection,
    exchange,
    userId,
    reason,
) => {
    const [result] = await connection.execute(
        `UPDATE shift_switches
         SET status = 'CANCELLED'
         WHERE switch_id = ? AND status = 'PENDING'`,
        [exchange.switch_id],
    )
    if (result.affectedRows === 1) {
        await writeActivity(connection, {
            userId,
            action: 'SHIFT_EXCHANGE_CANCELLED',
            switchId: exchange.switch_id,
            oldValue: { status: exchange.status },
            newValue: { status: 'CANCELLED', reason },
        })
    }
}

const hasOverlappingShift = async (
    connection,
    { employeeId, workDate, startTime, endTime },
) => {
    const [shifts] = await connection.execute(
        `SELECT shift_id
         FROM shifts
         WHERE employee_id = ?
           AND work_date = ?
           AND shift_status <> 'CANCELLED'
           AND start_time < ?
           AND end_time > ?
         LIMIT 1
         FOR UPDATE`,
        [employeeId, workDate, endTime, startTime],
    )
    return shifts.length > 0
}

const listShiftExchanges = async (req, res) => {
    try {
        const employee = await getEmployeeByUser(pool, req.user.user_id)
        if (!employee) {
            return res.status(404).json({
                success: false,
                message: 'Hồ sơ nhân viên không tồn tại.',
            })
        }

        const { week_start: weekStart, week_end: weekEnd } = req.validated.query
        const [exchanges] = await pool.execute(
            `${exchangeSelect}
             WHERE s.work_date BETWEEN ? AND ?
               AND requester_user.role = 'EMPLOYEE'
               AND (
                   replacement_user.role = 'EMPLOYEE'
                   OR ss.replacement_id IS NULL
               )
               AND (
                   ss.requester_id = ?
                   OR ss.replacement_id = ?
                   OR (
                       ss.status = 'PENDING'
                       AND ss.replacement_id IS NULL
                       AND ss.requester_id <> ?
                       AND s.shift_status = 'PUBLISHED'
                       AND EXISTS (
                           SELECT 1
                           FROM weekly_schedules ws
                           WHERE ws.week_start = DATE_SUB(
                               s.work_date,
                               INTERVAL WEEKDAY(s.work_date) DAY
                           )
                             AND ws.is_published = TRUE
                       )
                       AND TIME(s.start_time) = ss.original_start_time
                       AND TIME(s.end_time) = ss.original_end_time
                   )
               )
             ORDER BY s.work_date, ss.start_time, ss.switch_id`,
            [
                employee.employee_id,
                employee.employee_id,
                weekStart,
                weekEnd,
                employee.employee_id,
                employee.employee_id,
                employee.employee_id,
            ],
        )

        return res.json({
            success: true,
            data: exchanges.map((exchange) => ({
                ...exchange,
                requester_confirmed: Boolean(exchange.requester_confirmed),
                replacement_confirmed: Boolean(exchange.replacement_confirmed),
                is_requester: Boolean(exchange.is_requester),
                is_replacement: Boolean(exchange.is_replacement),
            })),
        })
    } catch (error) {
        return sendDatabaseError(
            res,
            'Không thể tải danh sách yêu cầu đổi ca.',
            error,
        )
    }
}

const createShiftExchange = async (req, res) => {
    const { shift_id: shiftId, start_time: startTime, end_time: endTime } =
        req.validated.body

    let connection
    let transactionStarted = false
    try {
        connection = await pool.getConnection()
        await connection.beginTransaction()
        transactionStarted = true

        const requester = await getEmployeeByUser(
            connection,
            req.user.user_id,
            true,
        )
        if (!requester) {
            await rollback(connection)
            transactionStarted = false
            return res.status(404).json({
                success: false,
                message: 'Hồ sơ nhân viên không tồn tại.',
            })
        }

        const shift = await getShiftForUpdate(connection, shiftId)
        if (!shift || shift.employee_id !== requester.employee_id) {
            await rollback(connection)
            transactionStarted = false
            return res.status(404).json({
                success: false,
                message: 'Không tìm thấy ca làm đã phân công cho bạn.',
            })
        }
        if (
            shift.shift_status !== 'PUBLISHED' ||
            !(await isWeekPublished(connection, shift.work_date))
        ) {
            await rollback(connection)
            transactionStarted = false
            return res.status(409).json({
                success: false,
                message: 'Chỉ có thể yêu cầu đổi ca đã được công bố.',
            })
        }

        const requestedStart = normalizeTime(startTime)
        const requestedEnd = normalizeTime(endTime)
        const shiftStart = normalizeTime(shift.start_time)
        const shiftEnd = normalizeTime(shift.end_time)
        if (
            !requestedStart ||
            !requestedEnd ||
            requestedEnd <= requestedStart ||
            requestedStart < shiftStart ||
            requestedEnd > shiftEnd
        ) {
            await rollback(connection)
            transactionStarted = false
            return res.status(400).json({
                success: false,
                message: 'Khoảng thời gian đổi phải nằm trọn trong ca làm.',
            })
        }

        const requestedStartAt = dateTimeFor(shift.work_date, requestedStart)
        const requestedEndAt = dateTimeFor(shift.work_date, requestedEnd)
        const [overlappingRequests] = await connection.execute(
            `SELECT switch_id
             FROM shift_switches
             WHERE requester_id = ?
               AND status = 'PENDING'
               AND start_time < ?
               AND end_time > ?
             LIMIT 1
             FOR UPDATE`,
            [requester.employee_id, requestedEndAt, requestedStartAt],
        )
        if (overlappingRequests.length > 0) {
            await rollback(connection)
            transactionStarted = false
            return res.status(409).json({
                success: false,
                message: 'Khoảng thời gian này đã có yêu cầu đổi ca đang chờ.',
            })
        }

        const [result] = await connection.execute(
            `INSERT INTO shift_switches
                (shift_id, requester_id, replacement_id, start_time, end_time,
                 original_start_time, original_end_time, status, created_at)
             VALUES (?, ?, NULL, ?, ?, ?, ?, 'PENDING', UTC_TIMESTAMP())`,
            [
                shift.shift_id,
                requester.employee_id,
                requestedStartAt,
                requestedEndAt,
                shiftStart,
                shiftEnd,
            ],
        )
        await writeActivity(connection, {
            userId: req.user.user_id,
            action: 'SHIFT_EXCHANGE_REQUESTED',
            switchId: result.insertId,
            oldValue: null,
            newValue: {
                switch_id: result.insertId,
                shift_id: shift.shift_id,
                requester_id: requester.employee_id,
                work_date: shift.work_date,
                start_time: requestedStartAt,
                end_time: requestedEndAt,
                status: 'PENDING',
            },
        })

        const exchange = await getExchangeForResponse(
            connection,
            result.insertId,
            requester.employee_id,
        )
        await connection.commit()
        transactionStarted = false
        return res.status(201).json({ success: true, data: exchange })
    } catch (error) {
        if (connection && transactionStarted) await rollback(connection)
        return sendDatabaseError(
            res,
            'Không thể tạo yêu cầu đổi ca.',
            error,
        )
    } finally {
        if (connection) connection.release()
    }
}

const volunteerForShiftExchange = async (req, res) => {
    const switchId = req.validated.params.switch_id
    const { start_time: startTime, end_time: endTime } = req.validated.body

    let connection
    let transactionStarted = false
    try {
        connection = await pool.getConnection()
        await connection.beginTransaction()
        transactionStarted = true

        const volunteer = await getEmployeeByUser(
            connection,
            req.user.user_id,
            true,
        )
        if (!volunteer) {
            await rollback(connection)
            transactionStarted = false
            return res.status(404).json({
                success: false,
                message: 'Hồ sơ nhân viên không tồn tại.',
            })
        }

        const exchange = await getExchangeForUpdate(connection, switchId)
        if (!exchange) {
            await rollback(connection)
            transactionStarted = false
            return res.status(404).json({
                success: false,
                message: 'Không tìm thấy yêu cầu đổi ca.',
            })
        }
        if (exchange.requester_id === volunteer.employee_id) {
            await rollback(connection)
            transactionStarted = false
            return res.status(403).json({
                success: false,
                message: 'Bạn không thể nhận thay ca do chính mình yêu cầu.',
            })
        }
        if (exchange.status !== 'PENDING' || exchange.replacement_id != null) {
            await rollback(connection)
            transactionStarted = false
            return res.status(409).json({
                success: false,
                message: 'Yêu cầu đổi ca không còn nhận đăng ký.',
            })
        }

        const shift = await getShiftForUpdate(connection, exchange.shift_id)
        if (!(await isSourceShiftCurrent(connection, exchange, shift))) {
            await markExchangeCancelled(
                connection,
                exchange,
                req.user.user_id,
                'Lịch đã thay đổi sau khi tạo yêu cầu.',
            )
            await connection.commit()
            transactionStarted = false
            return res.status(409).json({
                success: false,
                message: 'Lịch đã thay đổi; yêu cầu đổi ca đã được đóng.',
            })
        }

        const replacementStart = normalizeTime(startTime)
        const replacementEnd = normalizeTime(endTime)
        const requestedStart = exchange.requested_start_at.slice(11)
        const requestedEnd = exchange.requested_end_at.slice(11)
        if (
            !replacementStart ||
            !replacementEnd ||
            replacementEnd <= replacementStart ||
            replacementStart < requestedStart ||
            replacementEnd > requestedEnd ||
            exchange.requested_start_at.slice(0, 10) !== shift.work_date ||
            exchange.requested_end_at.slice(0, 10) !== shift.work_date
        ) {
            await rollback(connection)
            transactionStarted = false
            return res.status(400).json({
                success: false,
                message: 'Khoảng nhận thay phải nằm trọn trong thời gian được đề nghị.',
            })
        }

        const overlaps = await hasOverlappingShift(connection, {
            employeeId: volunteer.employee_id,
            workDate: shift.work_date,
            startTime: replacementStart,
            endTime: replacementEnd,
        })
        if (overlaps) {
            await rollback(connection)
            transactionStarted = false
            return res.status(409).json({
                success: false,
                message: 'Khoảng nhận thay bị trùng với ca làm hiện có của bạn.',
            })
        }

        const replacementStartAt = dateTimeFor(
            shift.work_date,
            replacementStart,
        )
        const replacementEndAt = dateTimeFor(shift.work_date, replacementEnd)
        const [updateResult] = await connection.execute(
            `UPDATE shift_switches
             SET replacement_id = ?, replacement_start_time = ?,
                 replacement_end_time = ?
             WHERE switch_id = ?
               AND status = 'PENDING'
               AND replacement_id IS NULL`,
            [
                volunteer.employee_id,
                replacementStartAt,
                replacementEndAt,
                switchId,
            ],
        )
        if (updateResult.affectedRows !== 1) {
            await rollback(connection)
            transactionStarted = false
            return res.status(409).json({
                success: false,
                message: 'Một nhân viên khác đã đăng ký nhận khoảng thời gian này.',
            })
        }

        await writeActivity(connection, {
            userId: req.user.user_id,
            action: 'SHIFT_EXCHANGE_VOLUNTEERED',
            switchId,
            oldValue: { replacement_id: null },
            newValue: {
                replacement_id: volunteer.employee_id,
                replacement_start_time: replacementStartAt,
                replacement_end_time: replacementEndAt,
                status: 'PENDING',
            },
        })
        const updatedExchange = await getExchangeForResponse(
            connection,
            switchId,
            volunteer.employee_id,
        )
        await connection.commit()
        transactionStarted = false
        return res.json({ success: true, data: updatedExchange })
    } catch (error) {
        if (connection && transactionStarted) await rollback(connection)
        return sendDatabaseError(
            res,
            'Không thể đăng ký nhận thay ca.',
            error,
        )
    } finally {
        if (connection) connection.release()
    }
}

const getRemainderSegments = (shift, replacementStart, replacementEnd) => {
    const segments = []
    if (replacementStart > shift.start_time) {
        segments.push({
            start_time: shift.start_time,
            end_time: replacementStart,
        })
    }
    if (replacementEnd < shift.end_time) {
        segments.push({
            start_time: replacementEnd,
            end_time: shift.end_time,
        })
    }
    return segments
}

const confirmShiftExchange = async (req, res) => {
    const switchId = req.validated.params.switch_id
    const { decision } = req.validated.body

    let connection
    let transactionStarted = false
    try {
        connection = await pool.getConnection()
        await connection.beginTransaction()
        transactionStarted = true

        const [previewRows] = await connection.execute(
            `SELECT requester_id, replacement_id
             FROM shift_switches
             WHERE switch_id = ?`,
            [switchId],
        )
        const preview = previewRows[0]
        if (!preview) {
            await rollback(connection)
            transactionStarted = false
            return res.status(404).json({
                success: false,
                message: 'Không tìm thấy yêu cầu đổi ca.',
            })
        }
        if (preview.replacement_id == null) {
            await rollback(connection)
            transactionStarted = false
            return res.status(409).json({
                success: false,
                message: 'Yêu cầu chưa có nhân viên đăng ký nhận thay.',
            })
        }

        const actor = await getEmployeeByUser(
            connection,
            req.user.user_id,
        )
        if (!actor) {
            await rollback(connection)
            transactionStarted = false
            return res.status(404).json({
                success: false,
                message: 'Hồ sơ nhân viên không tồn tại.',
            })
        }
        if (
            actor.employee_id !== preview.requester_id &&
            actor.employee_id !== preview.replacement_id
        ) {
            await rollback(connection)
            transactionStarted = false
            return res.status(404).json({
                success: false,
                message: 'Không tìm thấy yêu cầu đổi ca.',
            })
        }

        const participants = await getEmployeesForUpdate(connection, [
            preview.requester_id,
            preview.replacement_id,
        ])
        if (
            participants.length !== 2 ||
            participants.some((employee) => employee.user_role !== 'EMPLOYEE')
        ) {
            await rollback(connection)
            transactionStarted = false
            return res.status(409).json({
                success: false,
                message: 'Nhân viên tham gia không còn đủ điều kiện đổi ca.',
            })
        }

        const exchange = await getExchangeForUpdate(connection, switchId)
        if (
            !exchange ||
            exchange.requester_id !== preview.requester_id ||
            exchange.replacement_id !== preview.replacement_id
        ) {
            await rollback(connection)
            transactionStarted = false
            return res.status(409).json({
                success: false,
                message: 'Yêu cầu đổi ca đã thay đổi; vui lòng tải lại.',
            })
        }
        if (exchange.status !== 'PENDING') {
            await rollback(connection)
            transactionStarted = false
            return res.status(409).json({
                success: false,
                message: 'Yêu cầu đổi ca đã được xử lý.',
            })
        }

        const isRequester = actor.employee_id === exchange.requester_id
        const alreadyConfirmed = isRequester
            ? exchange.requester_confirmed_at
            : exchange.replacement_confirmed_at
        if (alreadyConfirmed) {
            await rollback(connection)
            transactionStarted = false
            return res.status(409).json({
                success: false,
                message: 'Bạn đã xác nhận yêu cầu đổi ca này.',
            })
        }

        if (decision === 'DECLINE') {
            const [updateResult] = await connection.execute(
                `UPDATE shift_switches
                 SET status = 'REJECTED'
                 WHERE switch_id = ?
                   AND status = 'PENDING'
                   AND replacement_id IS NOT NULL`,
                [switchId],
            )
            if (updateResult.affectedRows !== 1) {
                await rollback(connection)
                transactionStarted = false
                return res.status(409).json({
                    success: false,
                    message: 'Yêu cầu đổi ca đã được xử lý.',
                })
            }
            await writeActivity(connection, {
                userId: req.user.user_id,
                action: 'SHIFT_EXCHANGE_DECLINED',
                switchId,
                oldValue: { status: exchange.status },
                newValue: { status: 'REJECTED', declined_by: actor.employee_id },
            })
            const updatedExchange = await getExchangeForResponse(
                connection,
                switchId,
                actor.employee_id,
            )
            await connection.commit()
            transactionStarted = false
            return res.json({
                success: true,
                message: 'Yêu cầu đổi ca đã bị từ chối.',
                data: updatedExchange,
            })
        }

        const shift = await getShiftForUpdate(connection, exchange.shift_id)
        if (!(await isSourceShiftCurrent(connection, exchange, shift))) {
            await markExchangeCancelled(
                connection,
                exchange,
                req.user.user_id,
                'Lịch đã thay đổi sau khi tạo yêu cầu.',
            )
            await connection.commit()
            transactionStarted = false
            return res.status(409).json({
                success: false,
                message: 'Lịch đã thay đổi; yêu cầu đổi ca đã được đóng.',
            })
        }

        const replacementStart = normalizeTime(
            exchange.replacement_start_at?.slice(11),
        )
        const replacementEnd = normalizeTime(
            exchange.replacement_end_at?.slice(11),
        )
        if (
            !replacementStart ||
            !replacementEnd ||
            replacementStart < normalizeTime(shift.start_time) ||
            replacementEnd > normalizeTime(shift.end_time) ||
            replacementStart < exchange.requested_start_at.slice(11) ||
            replacementEnd > exchange.requested_end_at.slice(11) ||
            exchange.replacement_start_at.slice(0, 10) !== shift.work_date ||
            exchange.replacement_end_at.slice(0, 10) !== shift.work_date
        ) {
            await markExchangeCancelled(
                connection,
                exchange,
                req.user.user_id,
                'Khoảng nhận thay không còn hợp lệ.',
            )
            await connection.commit()
            transactionStarted = false
            return res.status(409).json({
                success: false,
                message: 'Khoảng nhận thay không còn hợp lệ; yêu cầu đã được đóng.',
            })
        }

        const overlaps = await hasOverlappingShift(connection, {
            employeeId: exchange.replacement_id,
            workDate: shift.work_date,
            startTime: replacementStart,
            endTime: replacementEnd,
        })
        if (overlaps) {
            await rollback(connection)
            transactionStarted = false
            return res.status(409).json({
                success: false,
                message: 'Khoảng nhận thay bị trùng với ca làm hiện có.',
            })
        }

        const otherParticipantConfirmed = isRequester
            ? exchange.replacement_confirmed_at
            : exchange.requester_confirmed_at
        if (!otherParticipantConfirmed) {
            const confirmationColumn = isRequester
                ? 'requester_confirmed_at'
                : 'replacement_confirmed_at'
            const [confirmationResult] = await connection.execute(
                `UPDATE shift_switches
                 SET ${confirmationColumn} = UTC_TIMESTAMP()
                 WHERE switch_id = ?
                   AND status = 'PENDING'
                   AND ${confirmationColumn} IS NULL`,
                [switchId],
            )
            if (confirmationResult.affectedRows !== 1) {
                await rollback(connection)
                transactionStarted = false
                return res.status(409).json({
                    success: false,
                    message: 'Bạn đã xác nhận yêu cầu đổi ca này.',
                })
            }
            await writeActivity(connection, {
                userId: req.user.user_id,
                action: 'SHIFT_EXCHANGE_CONFIRMED',
                switchId,
                oldValue: { status: exchange.status },
                newValue: {
                    status: 'PENDING',
                    confirmed_by: actor.employee_id,
                    awaiting_other_confirmation: true,
                },
            })
            const updatedExchange = await getExchangeForResponse(
                connection,
                switchId,
                actor.employee_id,
            )
            await connection.commit()
            transactionStarted = false
            return res.json({
                success: true,
                message: 'Đã ghi nhận xác nhận. Đang chờ nhân viên còn lại.',
                data: updatedExchange,
            })
        }

        const otherRequests = await connection.execute(
            `SELECT switch_id,
                    DATE_FORMAT(start_time, '%Y-%m-%d %H:%i:%s')
                        AS requested_start_at,
                    DATE_FORMAT(end_time, '%Y-%m-%d %H:%i:%s')
                        AS requested_end_at
             FROM shift_switches
             WHERE shift_id = ?
               AND status = 'PENDING'
               AND switch_id <> ?
             FOR UPDATE`,
            [shift.shift_id, switchId],
        )
        const pendingRequests = otherRequests[0]
        const remainders = getRemainderSegments(
            shift,
            replacementStart,
            replacementEnd,
        )
        const rebasedRequests = pendingRequests.map((pendingRequest) => {
            const requestedStart = normalizeTime(
                pendingRequest.requested_start_at.slice(11),
            )
            const requestedEnd = normalizeTime(
                pendingRequest.requested_end_at.slice(11),
            )
            const segment = remainders.find(
                (candidate) =>
                    requestedStart >= candidate.start_time &&
                    requestedEnd <= candidate.end_time,
            )
            return segment ? { ...pendingRequest, segment } : null
        })
        if (rebasedRequests.some((request) => request === null)) {
            await rollback(connection)
            transactionStarted = false
            return res.status(409).json({
                success: false,
                message: 'Có yêu cầu đổi ca khác bị trùng; lịch chưa được cập nhật.',
            })
        }

        const [cancelResult] = await connection.execute(
            `UPDATE shifts
             SET shift_status = 'CANCELLED'
             WHERE shift_id = ?
               AND employee_id = ?
               AND shift_status = 'PUBLISHED'`,
            [shift.shift_id, exchange.requester_id],
        )
        if (cancelResult.affectedRows !== 1) {
            await rollback(connection)
            transactionStarted = false
            return res.status(409).json({
                success: false,
                message: 'Ca làm đã thay đổi; vui lòng tải lại.',
            })
        }

        const savedRemainders = []
        for (const segment of remainders) {
            const [insertResult] = await connection.execute(
                `INSERT INTO shifts
                    (employee_id, work_date, start_time, end_time, shift_status)
                 VALUES (?, ?, ?, ?, 'PUBLISHED')`,
                [
                    exchange.requester_id,
                    shift.work_date,
                    segment.start_time,
                    segment.end_time,
                ],
            )
            savedRemainders.push({
                shift_id: insertResult.insertId,
                employee_id: exchange.requester_id,
                ...segment,
            })
        }

        for (const pendingRequest of rebasedRequests) {
            const remainder = savedRemainders.find(
                (segment) =>
                    segment.start_time === pendingRequest.segment.start_time &&
                    segment.end_time === pendingRequest.segment.end_time,
            )
            await connection.execute(
                `UPDATE shift_switches
                 SET shift_id = ?, original_start_time = ?,
                     original_end_time = ?
                 WHERE switch_id = ? AND status = 'PENDING'`,
                [
                    remainder.shift_id,
                    remainder.start_time,
                    remainder.end_time,
                    pendingRequest.switch_id,
                ],
            )
        }

        const [replacementShift] = await connection.execute(
            `INSERT INTO shifts
                (employee_id, work_date, start_time, end_time, shift_status)
             VALUES (?, ?, ?, ?, 'PUBLISHED')`,
            [
                exchange.replacement_id,
                shift.work_date,
                replacementStart,
                replacementEnd,
            ],
        )
        const [completeResult] = await connection.execute(
            `UPDATE shift_switches
             SET status = 'ACCEPTED',
                 requester_confirmed_at = COALESCE(
                     requester_confirmed_at, UTC_TIMESTAMP()
                 ),
                 replacement_confirmed_at = COALESCE(
                     replacement_confirmed_at, UTC_TIMESTAMP()
                 )
             WHERE switch_id = ?
               AND status = 'PENDING'
               AND replacement_id = ?`,
            [switchId, exchange.replacement_id],
        )
        if (completeResult.affectedRows !== 1) {
            await rollback(connection)
            transactionStarted = false
            return res.status(409).json({
                success: false,
                message: 'Yêu cầu đổi ca đã được xử lý.',
            })
        }

        await writeActivity(connection, {
            userId: req.user.user_id,
            action: 'SHIFT_EXCHANGE_COMPLETED',
            switchId,
            oldValue: {
                status: exchange.status,
                source_shift: {
                    shift_id: shift.shift_id,
                    employee_id: exchange.requester_id,
                    work_date: shift.work_date,
                    start_time: shift.start_time,
                    end_time: shift.end_time,
                    shift_status: shift.shift_status,
                },
            },
            newValue: {
                status: 'ACCEPTED',
                replacement_employee_id: exchange.replacement_id,
                replacement_interval: {
                    work_date: shift.work_date,
                    start_time: replacementStart,
                    end_time: replacementEnd,
                    shift_id: replacementShift.insertId,
                },
                requester_remaining_shifts: savedRemainders,
                rebased_pending_request_ids: rebasedRequests.map(
                    (request) => request.switch_id,
                ),
                confirmed_by: [exchange.requester_id, exchange.replacement_id],
            },
        })

        const updatedExchange = await getExchangeForResponse(
            connection,
            switchId,
            actor.employee_id,
        )
        await connection.commit()
        transactionStarted = false
        return res.json({
            success: true,
            message: 'Đổi ca đã được hai nhân viên xác nhận và cập nhật lịch.',
            data: updatedExchange,
        })
    } catch (error) {
        if (connection && transactionStarted) await rollback(connection)
        return sendDatabaseError(
            res,
            'Không thể xác nhận yêu cầu đổi ca.',
            error,
        )
    } finally {
        if (connection) connection.release()
    }
}

export {
    listShiftExchanges,
    createShiftExchange,
    volunteerForShiftExchange,
    confirmShiftExchange,
}
