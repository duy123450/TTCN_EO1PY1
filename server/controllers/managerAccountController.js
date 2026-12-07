import bcrypt from 'bcryptjs'
import pool from '../config/db.js'
import { revokeRefreshTokensForUser } from '../services/refreshTokenStore.js'

const sendDatabaseError = (res, message, error) => {
    console.error(`${message}:`, error.message)
    return res.status(500).json({
        success: false,
        message,
    })
}

const getManagerAccounts = async (_req, res) => {
    try {
        const [managers] = await pool.execute(
            `SELECT user_id, username, role, account_status, created_at
             FROM USERS
             WHERE role = 'MANAGER'
             ORDER BY user_id`,
        )

        return res.json({
            success: true,
            data: managers,
        })
    } catch (error) {
        return sendDatabaseError(res, 'Failed to retrieve manager accounts', error)
    }
}

const createManagerAccount = async (req, res) => {
    const username = req.validated.body.username.trim()
    const { password } = req.validated.body
    let connection
    let transactionStarted = false

    try {
        const passwordHash = await bcrypt.hash(password, 10)
        connection = await pool.getConnection()
        await connection.beginTransaction()
        transactionStarted = true

        const [existingUsers] = await connection.execute(
            'SELECT user_id FROM USERS WHERE username = ?',
            [username],
        )

        if (existingUsers.length > 0) {
            await connection.rollback()
            transactionStarted = false
            return res.status(409).json({
                success: false,
                message: 'Username is already in use',
            })
        }

        const [userResult] = await connection.execute(
            `INSERT INTO USERS (username, password_hash, role, account_status)
             VALUES (?, ?, 'MANAGER', 'ACTIVE')`,
            [username, passwordHash],
        )

        await connection.execute(
            `INSERT INTO ACTIVITY_LOGS
                (user_id, action, entity_type, entity_id, old_value, new_value)
             VALUES (?, 'MANAGER_ACCOUNT_CREATED', 'USER', ?, NULL, ?)`,
            [
                req.user.user_id,
                userResult.insertId,
                JSON.stringify({
                    username,
                    role: 'MANAGER',
                    account_status: 'ACTIVE',
                }),
            ],
        )

        await connection.commit()
        transactionStarted = false

        return res.status(201).json({
            success: true,
            data: {
                user_id: userResult.insertId,
                username,
                role: 'MANAGER',
                account_status: 'ACTIVE',
            },
        })
    } catch (error) {
        if (transactionStarted) {
            try {
                await connection.rollback()
            } catch (rollbackError) {
                console.error('Create manager account rollback error:', rollbackError.message)
            }
        }

        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({
                success: false,
                message: 'Username is already in use',
            })
        }

        return sendDatabaseError(res, 'Failed to create manager account', error)
    } finally {
        if (connection) {
            connection.release()
        }
    }
}

const updateManagerAccountStatus = async (req, res) => {
    const { id: userId } = req.validated.params
    const { account_status: nextAccountStatus } = req.validated.body
    let connection
    let transactionStarted = false

    try {
        connection = await pool.getConnection()
        await connection.beginTransaction()
        transactionStarted = true

        const [managers] = await connection.execute(
            `SELECT user_id, username, account_status
             FROM USERS
             WHERE user_id = ? AND role = 'MANAGER'
             FOR UPDATE`,
            [userId],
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
        if (manager.account_status === nextAccountStatus) {
            await connection.rollback()
            transactionStarted = false
            return res.status(409).json({
                success: false,
                message: 'Account already has the requested status',
            })
        }

        await connection.execute(
            'UPDATE USERS SET account_status = ? WHERE user_id = ?',
            [nextAccountStatus, manager.user_id],
        )
        await connection.execute(
            `INSERT INTO ACTIVITY_LOGS
                (user_id, action, entity_type, entity_id, old_value, new_value)
             VALUES (?, 'MANAGER_ACCOUNT_STATUS_CHANGED', 'USER', ?, ?, ?)`,
            [
                req.user.user_id,
                manager.user_id,
                JSON.stringify({ account_status: manager.account_status }),
                JSON.stringify({ account_status: nextAccountStatus }),
            ],
        )

        await connection.commit()
        transactionStarted = false

        if (nextAccountStatus !== 'ACTIVE') {
            revokeRefreshTokensForUser(manager.user_id)
        }

        return res.json({
            success: true,
            data: {
                user_id: manager.user_id,
                username: manager.username,
                role: 'MANAGER',
                account_status: nextAccountStatus,
            },
        })
    } catch (error) {
        if (transactionStarted) {
            try {
                await connection.rollback()
            } catch (rollbackError) {
                console.error('Update manager account status rollback error:', rollbackError.message)
            }
        }

        return sendDatabaseError(res, 'Failed to update manager account status', error)
    } finally {
        if (connection) {
            connection.release()
        }
    }
}

export {
    getManagerAccounts,
    createManagerAccount,
    updateManagerAccountStatus,
}
