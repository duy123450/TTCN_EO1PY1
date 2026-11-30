import assert from 'node:assert/strict'
import test from 'node:test'
import pool from '../config/db.js'
import {
    addRefreshToken,
    inspectRefreshToken,
    revokeRefreshTokensForUser,
} from '../services/refreshTokenStore.js'
import { updateEmployeeAccountStatus } from './employeeController.js'

const makeResponse = () => ({
    statusCode: 200,
    body: null,
    status(code) {
        this.statusCode = code
        return this
    },
    json(body) {
        this.body = body
        return this
    },
})

const makeHarness = (
    t,
    {
        accountStatus = 'ACTIVE',
        employmentStatus = 'ON_LEAVE',
        targetRole = 'EMPLOYEE',
        failAt = null,
        userId = 72_001,
        onCommit = () => {},
    } = {},
) => {
    const state = {
        accountStatus,
        committed: false,
        committedAuditEntries: [],
        employeeUpdates: 0,
        auditAttempts: 0,
        pendingAudit: null,
        rollbackCount: 0,
        statements: [],
    }

    const connection = {
        async beginTransaction() {},
        async execute(sql, params = []) {
            const statement = sql.replace(/\s+/g, ' ').trim().toLowerCase()
            state.statements.push(statement)

            if (
                statement.startsWith(
                    'select e.employee_id, e.user_id, u.account_status',
                )
            ) {
                state.targetQuery = statement
                return [
                    targetRole === 'EMPLOYEE'
                        ? [{
                            employee_id: 42,
                            user_id: userId,
                            employment_status: employmentStatus,
                            account_status: state.accountStatus,
                        }]
                        : [],
                ]
            }

            if (statement.startsWith('update users set account_status')) {
                if (failAt === 'update') {
                    throw new Error('account update failed')
                }
                state.accountStatus = params[0]
                return [{ affectedRows: 1 }]
            }

            if (statement.startsWith('update employees')) {
                state.employeeUpdates += 1
                return [{ affectedRows: 1 }]
            }

            if (statement.startsWith('insert into activity_logs')) {
                state.auditAttempts += 1
                state.auditStatement = statement
                if (failAt === 'audit') {
                    throw new Error('audit insert failed')
                }
                state.pendingAudit = params
                return [{ insertId: 1 }]
            }

            throw new Error(`Unexpected account status SQL: ${statement}`)
        },
        async commit() {
            state.committed = true
            if (state.pendingAudit) {
                state.committedAuditEntries.push(state.pendingAudit)
            }
            onCommit()
        },
        async rollback() {
            state.rollbackCount += 1
            state.accountStatus = accountStatus
            state.pendingAudit = null
        },
        release() {},
    }

    t.mock.method(pool, 'getConnection', async () => connection)

    const response = makeResponse()
    const request = {
        user: { user_id: 72_099 },
        validated: {
            params: { id: 42 },
            body: { account_status: 'LOCKED' },
        },
    }

    return { request, response, state }
}

test('manager lock updates only account status, audits it, and revokes sessions after commit', async (t) => {
    const userId = 72_101
    const refreshToken = {
        jti: 'fr03-lock-session-token',
        sessionId: 'fr03-lock-session',
        userId,
        token: 'fr03-lock-session-value',
        expiresAt: Date.now() + 60_000,
    }
    addRefreshToken(refreshToken)

    let tokenStatusAtCommit
    const { request, response, state } = makeHarness(t, {
        userId,
        onCommit: () => {
            tokenStatusAtCommit = inspectRefreshToken(
                refreshToken.token,
                refreshToken.jti,
                userId,
            ).status
        },
    })

    await updateEmployeeAccountStatus(request, response)

    assert.equal(response.statusCode, 200)
    assert.deepEqual(response.body, {
        success: true,
        data: { employee_id: 42, account_status: 'LOCKED' },
    })
    assert.equal(state.committed, true)
    assert.equal(state.accountStatus, 'LOCKED')
    assert.equal(state.employeeUpdates, 0)
    assert.match(state.targetQuery, /where e\.employee_id = \? and u\.role = 'employee' for update/)
    assert.equal(tokenStatusAtCommit, 'active')
    assert.equal(
        inspectRefreshToken(refreshToken.token, refreshToken.jti, userId).status,
        'revoked',
    )

    const [actorId, action, entityId, oldValue, newValue] =
        state.committedAuditEntries[0]
    assert.equal(actorId, request.user.user_id)
    assert.equal(action, 'EMPLOYEE_ACCOUNT_LOCKED')
    assert.match(state.auditStatement, /values \(\?, \?, 'user', \?, \?, \?\)/)
    assert.equal(entityId, userId)
    assert.deepEqual(JSON.parse(oldValue), { account_status: 'ACTIVE' })
    assert.deepEqual(JSON.parse(newValue), { account_status: 'LOCKED' })
})

test('manager unlock records status transition without restoring old sessions', async (t) => {
    const userId = 72_102
    const refreshToken = {
        jti: 'fr03-unlock-session-token',
        sessionId: 'fr03-unlock-session',
        userId,
        token: 'fr03-unlock-session-value',
        expiresAt: Date.now() + 60_000,
    }
    addRefreshToken(refreshToken)
    revokeRefreshTokensForUser(userId)

    const { request, response, state } = makeHarness(t, {
        accountStatus: 'LOCKED',
        employmentStatus: 'ON_LEAVE',
        userId,
    })
    request.validated.body.account_status = 'ACTIVE'

    await updateEmployeeAccountStatus(request, response)

    assert.equal(response.statusCode, 200)
    assert.deepEqual(response.body, {
        success: true,
        data: { employee_id: 42, account_status: 'ACTIVE' },
    })
    assert.equal(state.accountStatus, 'ACTIVE')
    assert.equal(state.employeeUpdates, 0)
    assert.equal(state.committedAuditEntries.length, 1)

    const [, action, entityId, oldValue, newValue] =
        state.committedAuditEntries[0]
    assert.equal(action, 'EMPLOYEE_ACCOUNT_UNLOCKED')
    assert.match(state.auditStatement, /values \(\?, \?, 'user', \?, \?, \?\)/)
    assert.equal(entityId, userId)
    assert.deepEqual(JSON.parse(oldValue), { account_status: 'LOCKED' })
    assert.deepEqual(JSON.parse(newValue), { account_status: 'ACTIVE' })
    assert.equal(
        inspectRefreshToken(refreshToken.token, refreshToken.jti, userId).status,
        'revoked',
    )
})

for (const [currentStatus, requestedStatus] of [
    ['INACTIVE', 'LOCKED'],
    ['INACTIVE', 'ACTIVE'],
    ['ACTIVE', 'ACTIVE'],
    ['LOCKED', 'LOCKED'],
]) {
    test(`rejects invalid account transition ${currentStatus} to ${requestedStatus}`, async (t) => {
        const { request, response, state } = makeHarness(t, {
            accountStatus: currentStatus,
        })
        request.validated.body.account_status = requestedStatus

        await updateEmployeeAccountStatus(request, response)

        assert.equal(response.statusCode, 409)
        assert.deepEqual(response.body, {
            success: false,
            message: 'Invalid account status transition',
        })
        assert.equal(state.rollbackCount, 1)
        assert.equal(state.accountStatus, currentStatus)
        assert.equal(state.auditAttempts, 0)
        assert.equal(state.committedAuditEntries.length, 0)
    })
}

for (const role of ['ADMIN', 'MANAGER']) {
    test(`manager cannot update a target linked to a ${role} account`, async (t) => {
        const { request, response, state } = makeHarness(t, {
            targetRole: role,
        })

        await updateEmployeeAccountStatus(request, response)

        assert.equal(response.statusCode, 404)
        assert.equal(state.rollbackCount, 1)
        assert.equal(state.accountStatus, 'ACTIVE')
        assert.equal(state.auditAttempts, 0)
        assert.equal(state.committedAuditEntries.length, 0)
    })
}

for (const failAt of ['update', 'audit']) {
    test(`${failAt} failure rolls back account status and creates no audit entry`, async (t) => {
        const userId = failAt === 'update' ? 72_103 : 72_104
        const refreshToken = {
            jti: `fr03-${failAt}-failure-token`,
            sessionId: `fr03-${failAt}-failure-session`,
            userId,
            token: `fr03-${failAt}-failure-value`,
            expiresAt: Date.now() + 60_000,
        }
        addRefreshToken(refreshToken)
        const { request, response, state } = makeHarness(t, {
            failAt,
            userId,
        })

        await updateEmployeeAccountStatus(request, response)

        assert.equal(response.statusCode, 500)
        assert.equal(state.rollbackCount, 1)
        assert.equal(state.accountStatus, 'ACTIVE')
        assert.equal(state.committed, false)
        assert.equal(state.committedAuditEntries.length, 0)
        assert.equal(
            inspectRefreshToken(refreshToken.token, refreshToken.jti, userId).status,
            'active',
        )
    })
}
