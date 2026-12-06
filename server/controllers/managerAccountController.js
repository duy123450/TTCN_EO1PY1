import bcrypt from 'bcryptjs'
import pool from '../config/db.js'
import { revokeRefreshTokensForUser } from '../services/refreshTokenStore.js'

const sendDatabaseError = (res, message, error) => {
    console.error(`${message}:`, error.message)
    return res.status(500).json({ success: false, message })
}

const getManagerAccounts = async (req, res) => {
    try {
        const [managers] = await pool.execute(
            `SELECT user_id, username, account_status, created_at, updated_at
             FROM users
             WHERE role = 'MANAGER'
             ORDER BY user_id`,
        )
        return res.json({ success: true, data: managers })
    } catch (error) {
        return sendDatabaseError(res, 'Failed to retrieve manager accounts', error)
    }
}

const createManagerAccount = async (req, res) => {
    const { username, password } = req.validated.body
    const normalizedUsername = username.trim()

    try {
        const passwordHash = await bcrypt.hash(password, 10)
        const connection = await pool.getConnection()
        try {
            await connection.beginTransaction()
            const [existingUsers] = await connection.execute(
                'SELECT user_id FROM users WHERE username = ? FOR UPDATE',
                [normalizedUsername],
            )
            if (existingUsers.length > 0) {
                await connection.rollback()
                return res.status(409).json({
                    success: false,
                    message: 'Username is already in use',
                })
            }

            const [result] = await connection.execute(
                `INSERT INTO users (username, password_hash, role, account_status)
                 VALUES (?, ?, 'MANAGER', 'ACTIVE')`,
                [normalizedUsername, passwordHash],
            )
            await connection.execute(
                `INSERT INTO activity_logs
                    (user_id, action, entity_type, entity_id, new_value)
                 VALUES (?, 'MANAGER_ACCOUNT_CREATED', 'USER', ?, ?)`,
                [
                    req.user.user_id,
                    result.insertId,
                    JSON.stringify({ username: normalizedUsername, role: 'MANAGER', account_status: 'ACTIVE' }),
                ],
            )
            await connection.commit()
            return res.status(201).json({
                success: true,
                data: {
                    user_id: result.insertId,
                    username: normalizedUsername,
                    role: 'MANAGER',
                    account_status: 'ACTIVE',
                },
            })
        } catch (error) {
            await connection.rollback()
            if (error.code === 'ER_DUP_ENTRY') {
                return res.status(409).json({
                    success: false,
                    message: 'Username is already in use',
                })
            }
            throw error
        } finally {
            connection.release()
        }
    } catch (error) {
        return sendDatabaseError(res, 'Failed to create manager account', error)
    }
}

const updateManagerAccountStatus = async (req, res) => {
    let connection
    let transactionStarted = false
    try {
        const { id } = req.validated.params
        const { account_status: nextStatus } = req.validated.body
        connection = await pool.getConnection()
        await connection.beginTransaction()
        transactionStarted = true

        const [managers] = await connection.execute(
            `SELECT user_id, username, account_status
             FROM users
             WHERE user_id = ? AND role = 'MANAGER'
             FOR UPDATE`,
            [id],
        )
        if (managers.length === 0) {
            await connection.rollback()
            transactionStarted = false
            return res.status(404).json({
                success: false,
                message: 'Manager account not found',
            })
        }

        const manager = managers[0]
        if (manager.account_status === nextStatus) {
            await connection.rollback()
            transactionStarted = false
            return res.status(409).json({
                success: false,
                message: 'Manager account already has this status',
            })
        }

        await connection.execute(
            'UPDATE users SET account_status = ? WHERE user_id = ? AND role = \'MANAGER\'',
            [nextStatus, id],
        )
        await connection.execute(
            `INSERT INTO activity_logs
                (user_id, action, entity_type, entity_id, old_value, new_value)
             VALUES (?, 'MANAGER_ACCOUNT_STATUS_UPDATED', 'USER', ?, ?, ?)`,
            [
                req.user.user_id,
                id,
                JSON.stringify({ account_status: manager.account_status }),
                JSON.stringify({ account_status: nextStatus }),
            ],
        )
        await connection.commit()
        transactionStarted = false

        if (nextStatus !== 'ACTIVE') {
            revokeRefreshTokensForUser(manager.user_id)
        }

        return res.json({
            success: true,
            data: {
                user_id: manager.user_id,
                username: manager.username,
                account_status: nextStatus,
            },
        })
    } catch (error) {
        if (connection && transactionStarted) {
            try {
                await connection.rollback()
            } catch (rollbackError) {
                console.error('Update manager account status rollback error:', rollbackError.message)
            }
        }
        return sendDatabaseError(res, 'Failed to update manager account status', error)
    } finally {
        if (connection) connection.release()
    }
}

export {
    getManagerAccounts,
    createManagerAccount,
    updateManagerAccountStatus,
}
