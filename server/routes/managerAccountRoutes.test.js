import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import bcrypt from 'bcryptjs'
import express from 'express'
import jwt from 'jsonwebtoken'
import pool from '../config/db.js'
import { getJwtConfig } from '../config/jwt.js'
import {
    addRefreshToken,
    inspectRefreshToken,
} from '../services/refreshTokenStore.js'
import managerAccountRoutes from './managerAccountRoutes.js'

const userIdByRole = {
    EMPLOYEE: 601,
    MANAGER: 602,
    ADMIN: 603,
}

const makeToken = (role, userId = userIdByRole[role]) =>
    jwt.sign(
        {
            user_id: userId,
            username: `${role.toLowerCase()}-manager-account-test`,
            role,
            token_type: 'access',
        },
        getJwtConfig().accessSecret,
        { algorithm: 'HS256', expiresIn: '5m' },
    )

const startTestServer = async (t, { accounts = [] } = {}) => {
    const state = {
        accounts: [
            {
                user_id: userIdByRole.ADMIN,
                username: 'system-admin',
                role: 'ADMIN',
                account_status: 'ACTIVE',
                created_at: '2026-12-01 09:00:00',
            },
            {
                user_id: userIdByRole.EMPLOYEE,
                username: 'employee-one',
                role: 'EMPLOYEE',
                account_status: 'ACTIVE',
                created_at: '2026-12-01 09:00:00',
            },
            ...accounts,
        ],
        audits: [],
        nextUserId: 701,
        rollbackCount: 0,
        commitCount: 0,
        updates: [],
        statements: [],
    }

    t.mock.method(pool, 'execute', async (sql, params = []) => {
        const statement = sql.replace(/\s+/g, ' ').trim().toLowerCase()
        state.statements.push(statement)

        if (statement.startsWith('select user_id, username, role, account_status, created_at from users')) {
            return [[
                ...state.accounts
                    .filter((account) => account.role === 'MANAGER')
                    .map(({
                        user_id,
                        username,
                        role,
                        account_status,
                        created_at,
                    }) => ({
                        user_id,
                        username,
                        role,
                        account_status,
                        created_at,
                    })),
            ]]
        }

        if (statement.startsWith('select user_id, username, role, account_status from users')) {
            const user = state.accounts.find(
                (account) => account.user_id === Number(params[0]),
            ) ?? (
                Number(params[0]) === userIdByRole.MANAGER
                    ? {
                        user_id: userIdByRole.MANAGER,
                        username: 'manager-session-user',
                        role: 'MANAGER',
                        account_status: 'ACTIVE',
                    }
                    : null
            )
            return [user ? [{
                user_id: user.user_id,
                username: user.username,
                role: user.role,
                account_status: user.account_status,
            }] : []]
        }

        throw new Error(`Unexpected manager route SQL: ${statement}`)
    })

    t.mock.method(pool, 'getConnection', async () => ({
        async beginTransaction() {},
        async execute(sql, params = []) {
            const statement = sql.replace(/\s+/g, ' ').trim().toLowerCase()
            state.statements.push(statement)

            if (statement.startsWith('select user_id from users where username = ?')) {
                const user = state.accounts.find(
                    (account) =>
                        account.username.toLowerCase() === params[0].toLowerCase(),
                )
                return [user ? [{ user_id: user.user_id }] : []]
            }

            if (statement.startsWith('insert into users')) {
                const user = {
                    user_id: state.nextUserId++,
                    username: params[0],
                    password_hash: params[1],
                    role: 'MANAGER',
                    account_status: 'ACTIVE',
                    created_at: '2026-12-06 09:00:00',
                }
                state.accounts.push(user)
                return [{ insertId: user.user_id }]
            }

            if (statement.startsWith('select user_id, username, account_status from users')) {
                const user = state.accounts.find(
                    (account) =>
                        account.user_id === Number(params[0]) &&
                        account.role === 'MANAGER',
                )
                return [user ? [{
                    user_id: user.user_id,
                    username: user.username,
                    account_status: user.account_status,
                }] : []]
            }

            if (statement.startsWith('update users set account_status')) {
                const user = state.accounts.find(
                    (account) => account.user_id === Number(params[1]),
                )
                state.updates.push({ user_id: user?.user_id, status: params[0] })
                if (user) user.account_status = params[0]
                return [{ affectedRows: user ? 1 : 0 }]
            }

            if (statement.startsWith('insert into activity_logs')) {
                state.audits.push({
                    statement,
                    values: params,
                })
                return [{ insertId: state.audits.length }]
            }

            throw new Error(`Unexpected manager transaction SQL: ${statement}`)
        },
        async commit() {
            state.commitCount += 1
        },
        async rollback() {
            state.rollbackCount += 1
        },
        release() {},
    }))

    const app = express()
    app.use(express.json())
    app.use('/api/admin/managers', managerAccountRoutes)
    const server = app.listen(0, '127.0.0.1')
    await new Promise((resolve, reject) => {
        server.once('listening', resolve)
        server.once('error', reject)
    })
    t.after(
        () =>
            new Promise((resolve, reject) =>
                server.close((error) => (error ? reject(error) : resolve())),
            ),
    )

    return {
        baseUrl: `http://127.0.0.1:${server.address().port}`,
        state,
    }
}

test('manager APIs require authentication and ADMIN role', async (t) => {
    const { baseUrl } = await startTestServer(t)

    const anonymous = await fetch(`${baseUrl}/api/admin/managers`)
    assert.equal(anonymous.status, 401)

    for (const role of ['MANAGER', 'EMPLOYEE']) {
        const response = await fetch(`${baseUrl}/api/admin/managers`, {
            headers: { Authorization: `Bearer ${makeToken(role)}` },
        })
        assert.equal(response.status, 403)
    }
})

test('ADMIN lists manager accounts without password hashes', async (t) => {
    const manager = {
        user_id: 701,
        username: 'store-manager',
        role: 'MANAGER',
        account_status: 'LOCKED',
        created_at: '2026-12-01 09:00:00',
        password_hash: 'must-not-be-selected',
    }
    const { baseUrl, state } = await startTestServer(t, {
        accounts: [manager],
    })
    const response = await fetch(`${baseUrl}/api/admin/managers`, {
        headers: { Authorization: `Bearer ${makeToken('ADMIN')}` },
    })

    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), {
        success: true,
        data: [{
            user_id: 701,
            username: 'store-manager',
            role: 'MANAGER',
            account_status: 'LOCKED',
            created_at: '2026-12-01 09:00:00',
        }],
    })
    assert.match(
        state.statements.find((statement) => statement.includes('from users where role')),
        /where role = 'manager'/,
    )
    assert.equal(
        state.statements.some((statement) => statement.includes('password_hash')),
        false,
    )
})

test('ADMIN creates only MANAGER accounts with hashed credentials and an audit record', async (t) => {
    const { baseUrl, state } = await startTestServer(t)
    const response = await fetch(`${baseUrl}/api/admin/managers`, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${makeToken('ADMIN')}`,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({
            username: '  new-manager  ',
            password: 'Initial-password-123',
        }),
    })
    const responseBody = await response.json()

    assert.equal(response.status, 201)
    assert.deepEqual(responseBody, {
        success: true,
        data: {
            user_id: 701,
            username: 'new-manager',
            role: 'MANAGER',
            account_status: 'ACTIVE',
        },
    })
    assert.equal(JSON.stringify(responseBody).includes('password_hash'), false)
    assert.equal(JSON.stringify(responseBody).includes('Initial-password-123'), false)
    const savedAccount = state.accounts.find((account) => account.user_id === 701)
    assert.equal(savedAccount.role, 'MANAGER')
    assert.equal(savedAccount.account_status, 'ACTIVE')
    assert.notEqual(savedAccount.password_hash, 'Initial-password-123')
    assert.equal(
        await bcrypt.compare('Initial-password-123', savedAccount.password_hash),
        true,
    )
    assert.equal(state.commitCount, 1)
    assert.equal(state.audits[0].values[0], userIdByRole.ADMIN)
    assert.equal(state.audits[0].values[1], 701)

    const roleOverride = await fetch(`${baseUrl}/api/admin/managers`, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${makeToken('ADMIN')}`,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({
            username: 'role-override',
            password: 'Initial-password-123',
            role: 'ADMIN',
        }),
    })
    assert.equal(roleOverride.status, 400)
    assert.equal(state.accounts.some((account) => account.username === 'role-override'), false)
})

test('duplicate manager usernames are rejected', async (t) => {
    const { baseUrl, state } = await startTestServer(t, {
        accounts: [{
            user_id: 701,
            username: 'existing-manager',
            role: 'MANAGER',
            account_status: 'ACTIVE',
            created_at: '2026-12-01 09:00:00',
        }],
    })
    const response = await fetch(`${baseUrl}/api/admin/managers`, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${makeToken('ADMIN')}`,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({
            username: 'existing-manager',
            password: 'Initial-password-123',
        }),
    })

    assert.equal(response.status, 409)
    assert.equal(state.rollbackCount, 1)
    assert.equal(state.commitCount, 0)
    assert.equal(state.accounts.length, 3)
})

test('ADMIN updates MANAGER status, revokes sessions, and cannot change an ADMIN account', async (t) => {
    const manager = {
        user_id: 701,
        username: 'store-manager',
        role: 'MANAGER',
        account_status: 'ACTIVE',
        created_at: '2026-12-01 09:00:00',
    }
    const { baseUrl, state } = await startTestServer(t, {
        accounts: [manager],
    })
    const refreshToken = {
        jti: `manager-lock-${randomUUID()}`,
        sessionId: `manager-lock-session-${randomUUID()}`,
        userId: manager.user_id,
        token: `manager-lock-refresh-${randomUUID()}`,
        expiresAt: Date.now() + 60_000,
    }
    addRefreshToken(refreshToken)

    const response = await fetch(
        `${baseUrl}/api/admin/managers/701/account-status`,
        {
            method: 'PATCH',
            headers: {
                Authorization: `Bearer ${makeToken('ADMIN')}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ account_status: 'LOCKED' }),
        },
    )

    assert.equal(response.status, 200)
    assert.deepEqual((await response.json()).data, {
        user_id: 701,
        username: 'store-manager',
        role: 'MANAGER',
        account_status: 'LOCKED',
    })
    assert.deepEqual(state.updates, [{ user_id: 701, status: 'LOCKED' }])
    assert.equal(state.commitCount, 1)
    assert.equal(state.audits[0].values[0], userIdByRole.ADMIN)
    assert.equal(
        JSON.parse(state.audits[0].values[2]).account_status,
        'ACTIVE',
    )
    assert.equal(
        JSON.parse(state.audits[0].values[3]).account_status,
        'LOCKED',
    )
    assert.equal(
        inspectRefreshToken(
            refreshToken.token,
            refreshToken.jti,
            refreshToken.userId,
        ).status,
        'revoked',
    )

    const existingManagerSession = await fetch(
        `${baseUrl}/api/admin/managers`,
        { headers: { Authorization: `Bearer ${makeToken('MANAGER', 701)}` } },
    )
    assert.equal(existingManagerSession.status, 401)

    const adminStatus = state.accounts.find(
        (account) => account.user_id === userIdByRole.ADMIN,
    ).account_status
    const adminTarget = await fetch(
        `${baseUrl}/api/admin/managers/${userIdByRole.ADMIN}/account-status`,
        {
            method: 'PATCH',
            headers: {
                Authorization: `Bearer ${makeToken('ADMIN')}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ account_status: 'LOCKED' }),
        },
    )
    assert.equal(adminTarget.status, 404)
    assert.equal(
        state.accounts.find(
            (account) => account.user_id === userIdByRole.ADMIN,
        ).account_status,
        adminStatus,
    )
    assert.equal(state.updates.length, 1)
})
