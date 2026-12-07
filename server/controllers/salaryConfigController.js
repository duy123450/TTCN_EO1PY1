import pool from '../config/db.js'

const lockName = 'crane_tea_salary_configs_write'

const sendDatabaseError = (res, message, error) => {
    console.error(`${message}:`, error.message)
    return res.status(500).json({
        success: false,
        message: 'Không thể lưu cấu hình lương. Vui lòng thử lại.',
    })
}

const serializeConfig = (config) => ({
    config_id: config.config_id,
    employee_type: config.employee_type,
    hourly_rate: Number(config.hourly_rate),
    probation_hourly_rate: Number(config.probation_hourly_rate),
    effective_from: config.effective_from,
    effective_to: config.effective_to,
})

const overlaps = (config, candidate, excludedId = null) =>
    config.config_id !== excludedId &&
    config.employee_type === candidate.employee_type &&
    config.effective_from <= (candidate.effective_to ?? '9999-12-31') &&
    (config.effective_to ?? '9999-12-31') >= candidate.effective_from

const acquireWriteLock = async (connection) => {
    const [rows] = await connection.execute(
        'SELECT GET_LOCK(?, 10) AS acquired',
        [lockName],
    )
    return Number(rows[0]?.acquired) === 1
}

const releaseWriteLock = async (connection) => {
    const [rows] = await connection.execute(
        'SELECT RELEASE_LOCK(?) AS released',
        [lockName],
    )
    if (Number(rows[0]?.released) !== 1) {
        throw new Error('Salary configuration lock was not released')
    }
}

const readLockedConfigs = async (connection) => {
    const [rows] = await connection.execute(
        `SELECT config_id, employee_type, hourly_rate, probation_hourly_rate,
                DATE_FORMAT(effective_from, '%Y-%m-%d') AS effective_from,
                DATE_FORMAT(effective_to, '%Y-%m-%d') AS effective_to
         FROM SALARY_CONFIGS
         ORDER BY config_id
         FOR UPDATE`,
    )
    return rows
}

const writeConfigLog = async (
    connection,
    { userId, action, configId, oldValue, newValue },
) => {
    await connection.execute(
        `INSERT INTO ACTIVITY_LOGS
            (user_id, action, entity_type, entity_id, old_value, new_value)
         VALUES (?, ?, 'SALARY_CONFIG', ?, ?, ?)`,
        [
            userId,
            action,
            configId,
            oldValue === null ? null : JSON.stringify(oldValue),
            JSON.stringify(newValue),
        ],
    )
}

const rollback = async (connection) => {
    try {
        await connection.rollback()
    } catch (error) {
        console.error('Salary configuration rollback error:', error.message)
    }
}

const getSalaryConfigs = async (_req, res) => {
    try {
        const [configs] = await pool.execute(
            `SELECT config_id, employee_type, hourly_rate, probation_hourly_rate,
                    DATE_FORMAT(effective_from, '%Y-%m-%d') AS effective_from,
                    DATE_FORMAT(effective_to, '%Y-%m-%d') AS effective_to
             FROM SALARY_CONFIGS
             ORDER BY employee_type, effective_from DESC, config_id DESC`,
        )
        return res.json({
            success: true,
            data: configs.map(serializeConfig),
        })
    } catch (error) {
        console.error('Failed to retrieve salary configurations:', error.message)
        return res.status(500).json({
            success: false,
            message: 'Không thể tải cấu hình lương. Vui lòng thử lại.',
        })
    }
}

const createSalaryConfig = async (req, res) => {
    const candidate = req.validated.body
    let connection
    let lockAcquired = false
    let transactionStarted = false

    try {
        connection = await pool.getConnection()
        lockAcquired = await acquireWriteLock(connection)
        if (!lockAcquired) {
            return res.status(503).json({
                success: false,
                message: 'Hệ thống đang cập nhật cấu hình lương. Vui lòng thử lại.',
            })
        }
        await connection.beginTransaction()
        transactionStarted = true
        const configs = await readLockedConfigs(connection)
        if (configs.some((config) => overlaps(config, candidate))) {
            await rollback(connection)
            transactionStarted = false
            return res.status(409).json({
                success: false,
                message: 'Khoảng hiệu lực bị trùng với cấu hình cùng loại nhân viên.',
            })
        }

        const [result] = await connection.execute(
            `INSERT INTO SALARY_CONFIGS
                (employee_type, hourly_rate, probation_hourly_rate,
                 effective_from, effective_to)
             VALUES (?, ?, ?, ?, ?)`,
            [
                candidate.employee_type,
                candidate.hourly_rate,
                candidate.probation_hourly_rate,
                candidate.effective_from,
                candidate.effective_to,
            ],
        )
        const config = serializeConfig({
            config_id: result.insertId,
            ...candidate,
        })
        await writeConfigLog(connection, {
            userId: req.user.user_id,
            action: 'SALARY_CONFIG_CREATED',
            configId: config.config_id,
            oldValue: null,
            newValue: config,
        })
        await connection.commit()
        transactionStarted = false
        return res.status(201).json({ success: true, data: config })
    } catch (error) {
        if (transactionStarted) await rollback(connection)
        return sendDatabaseError(res, 'Failed to create salary configuration', error)
    } finally {
        if (lockAcquired) {
            try {
                await releaseWriteLock(connection)
            } catch (error) {
                console.error('Salary configuration lock release error:', error.message)
            }
        }
        if (connection) connection.release()
    }
}

const updateSalaryConfig = async (req, res) => {
    const { id } = req.validated.params
    const candidate = req.validated.body
    let connection
    let lockAcquired = false
    let transactionStarted = false

    try {
        connection = await pool.getConnection()
        lockAcquired = await acquireWriteLock(connection)
        if (!lockAcquired) {
            return res.status(503).json({
                success: false,
                message: 'Hệ thống đang cập nhật cấu hình lương. Vui lòng thử lại.',
            })
        }
        await connection.beginTransaction()
        transactionStarted = true
        const configs = await readLockedConfigs(connection)
        const previous = configs.find((config) => Number(config.config_id) === id)
        if (!previous) {
            await rollback(connection)
            transactionStarted = false
            return res.status(404).json({
                success: false,
                message: 'Không tìm thấy cấu hình lương.',
            })
        }
        if (
            previous.effective_from <= new Date().toISOString().slice(0, 10) ||
            candidate.effective_from <= new Date().toISOString().slice(0, 10)
        ) {
            await rollback(connection)
            transactionStarted = false
            return res.status(409).json({
                success: false,
                message: 'Không thể sửa mức lương đã bắt đầu hiệu lực; hãy tạo cấu hình mới.',
            })
        }
        if (configs.some((config) => overlaps(config, candidate, id))) {
            await rollback(connection)
            transactionStarted = false
            return res.status(409).json({
                success: false,
                message: 'Khoảng hiệu lực bị trùng với cấu hình cùng loại nhân viên.',
            })
        }

        await connection.execute(
            `UPDATE SALARY_CONFIGS
             SET employee_type = ?, hourly_rate = ?, probation_hourly_rate = ?,
                 effective_from = ?, effective_to = ?
             WHERE config_id = ?`,
            [
                candidate.employee_type,
                candidate.hourly_rate,
                candidate.probation_hourly_rate,
                candidate.effective_from,
                candidate.effective_to,
                id,
            ],
        )
        const config = serializeConfig({ config_id: id, ...candidate })
        await writeConfigLog(connection, {
            userId: req.user.user_id,
            action: 'SALARY_CONFIG_UPDATED',
            configId: id,
            oldValue: serializeConfig(previous),
            newValue: config,
        })
        await connection.commit()
        transactionStarted = false
        return res.json({ success: true, data: config })
    } catch (error) {
        if (transactionStarted) await rollback(connection)
        return sendDatabaseError(res, 'Failed to update salary configuration', error)
    } finally {
        if (lockAcquired) {
            try {
                await releaseWriteLock(connection)
            } catch (error) {
                console.error('Salary configuration lock release error:', error.message)
            }
        }
        if (connection) connection.release()
    }
}

const updateSalaryConfigPeriod = async (req, res) => {
    const { id } = req.validated.params
    const { effective_to: effectiveTo } = req.validated.body
    let connection
    let lockAcquired = false
    let transactionStarted = false

    try {
        connection = await pool.getConnection()
        lockAcquired = await acquireWriteLock(connection)
        if (!lockAcquired) {
            return res.status(503).json({
                success: false,
                message: 'Hệ thống đang cập nhật cấu hình lương. Vui lòng thử lại.',
            })
        }
        await connection.beginTransaction()
        transactionStarted = true
        const configs = await readLockedConfigs(connection)
        const previous = configs.find((config) => Number(config.config_id) === id)
        if (!previous) {
            await rollback(connection)
            transactionStarted = false
            return res.status(404).json({
                success: false,
                message: 'Không tìm thấy cấu hình lương.',
            })
        }
        if (
            previous.effective_to !== null &&
            previous.effective_to < new Date().toISOString().slice(0, 10)
        ) {
            await rollback(connection)
            transactionStarted = false
            return res.status(409).json({
                success: false,
                message: 'Không thể thay đổi kỳ hiệu lực của cấu hình đã kết thúc.',
            })
        }

        const candidate = { ...previous, effective_to: effectiveTo }
        if (
            candidate.effective_to !== null &&
            candidate.effective_to < candidate.effective_from
        ) {
            await rollback(connection)
            transactionStarted = false
            return res.status(400).json({
                success: false,
                message: 'Ngày kết thúc phải bằng hoặc sau ngày bắt đầu.',
            })
        }
        if (configs.some((config) => overlaps(config, candidate, id))) {
            await rollback(connection)
            transactionStarted = false
            return res.status(409).json({
                success: false,
                message: 'Khoảng hiệu lực bị trùng với cấu hình cùng loại nhân viên.',
            })
        }

        await connection.execute(
            'UPDATE SALARY_CONFIGS SET effective_to = ? WHERE config_id = ?',
            [effectiveTo, id],
        )
        const config = serializeConfig(candidate)
        await writeConfigLog(connection, {
            userId: req.user.user_id,
            action: 'SALARY_CONFIG_PERIOD_UPDATED',
            configId: id,
            oldValue: serializeConfig(previous),
            newValue: config,
        })
        await connection.commit()
        transactionStarted = false
        return res.json({ success: true, data: config })
    } catch (error) {
        if (transactionStarted) await rollback(connection)
        return sendDatabaseError(res, 'Failed to update salary configuration period', error)
    } finally {
        if (lockAcquired) {
            try {
                await releaseWriteLock(connection)
            } catch (error) {
                console.error('Salary configuration lock release error:', error.message)
            }
        }
        if (connection) connection.release()
    }
}

export {
    createSalaryConfig,
    getSalaryConfigs,
    updateSalaryConfig,
    updateSalaryConfigPeriod,
}
