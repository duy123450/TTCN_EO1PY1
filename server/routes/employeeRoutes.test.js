import assert from 'node:assert/strict'
import test from 'node:test'
import express from 'express'
import jwt from 'jsonwebtoken'
import pool from '../config/db.js'
import { getJwtConfig } from '../config/jwt.js'
import employeeRoutes from './employeeRoutes.js'

const userIdByRole = {
    EMPLOYEE: 601,
    MANAGER: 602,
    ADMIN: 603,
}

const makeToken = (role) =>
    jwt.sign(
        {
            user_id: userIdByRole[role],
            username: `${role.toLowerCase()}-employee-route-test`,
            role,
            token_type: 'access',
        },
        getJwtConfig().accessSecret,
        { algorithm: 'HS256', expiresIn: '5m' },
    )

const startTestServer = async (
    t,
    { role, employeeId = null, onProfileLookup = () => {} } = {},
) => {
    const userId = userIdByRole[role]
    const roleByUserId = new Map(
        Object.entries(userIdByRole).map(([userRole, id]) => [id, userRole]),
    )

    t.mock.method(pool, 'execute', async (sql, params = []) => {
        const statement = sql.replace(/\s+/g, ' ').trim().toLowerCase()

        if (statement.startsWith('select user_id, username, role, account_status')) {
            const userRole = roleByUserId.get(params[0])
            return [
                userRole
                    ? [{
                        user_id: params[0],
                        username: `${userRole.toLowerCase()}-current`,
                        role: userRole,
                        account_status: 'ACTIVE',
                    }]
                    : [],
            ]
        }

        if (statement.startsWith('select e.employee_id from employees e')) {
            return [
                employeeId === Number(params[1]) && params[0] === userId
                    ? [{ employee_id: employeeId }]
                    : [],
            ]
        }

        if (
            statement.startsWith(
                'select e.full_name, e.phone, e.date_of_birth, e.employee_type',
            )
        ) {
            onProfileLookup(params[0])
            return [
                params[0] === userId && employeeId !== null
                    ? [{
                        full_name: 'Employee Profile',
                        phone: '0123456789',
                        date_of_birth: '1995-04-12',
                        employee_type: 'FULL_TIME',
                        start_date: '2024-02-01',
                        employment_status: 'ACTIVE',
                        probation_status: 'PASSED',
                    }]
                    : [],
            ]
        }

        if (statement.startsWith('select e.employee_id, e.user_id, e.full_name')) {
            return [
                employeeId === Number(params[0])
                    ? [{
                        employee_id: employeeId,
                        user_id: userId,
                        username: 'employee-current',
                    }]
                    : [],
            ]
        }

        throw new Error(`Unexpected employee route test SQL: ${statement}`)
    })

    const app = express()
    app.use(express.json())
    app.use('/api/employees', employeeRoutes)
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

    return `http://127.0.0.1:${server.address().port}`
}

test('employee self-profile uses authenticated identity and returns only profile fields', async (t) => {
    const profileLookupUserIds = []
    const baseUrl = await startTestServer(t, {
        role: 'EMPLOYEE',
        employeeId: 42,
        onProfileLookup: (userId) => profileLookupUserIds.push(userId),
    })
    const response = await fetch(
        `${baseUrl}/api/employees/me?employee_id=43&user_id=602`,
        {
            headers: { Authorization: `Bearer ${makeToken('EMPLOYEE')}` },
        },
    )

    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), {
        success: true,
        data: {
            full_name: 'Employee Profile',
            phone: '0123456789',
            date_of_birth: '1995-04-12',
            employee_type: 'FULL_TIME',
            start_date: '2024-02-01',
            employment_status: 'ACTIVE',
            probation_status: 'PASSED',
        },
    })
    assert.deepEqual(profileLookupUserIds, [userIdByRole.EMPLOYEE])
})

test('manager and admin cannot access the employee self-profile endpoint', async (t) => {
    for (const role of ['MANAGER', 'ADMIN']) {
        const baseUrl = await startTestServer(t, { role, employeeId: 42 })
        const response = await fetch(`${baseUrl}/api/employees/me`, {
            headers: { Authorization: `Bearer ${makeToken(role)}` },
        })

        assert.equal(response.status, 403)
        assert.deepEqual(await response.json(), {
            success: false,
            message: 'Insufficient permissions',
        })
    }
})

test('employee without a linked employee profile receives not found', async (t) => {
    const baseUrl = await startTestServer(t, { role: 'EMPLOYEE' })
    const response = await fetch(`${baseUrl}/api/employees/me`, {
        headers: { Authorization: `Bearer ${makeToken('EMPLOYEE')}` },
    })

    assert.equal(response.status, 404)
    assert.deepEqual(await response.json(), {
        success: false,
        message: 'Employee profile not found',
    })
})

test('employee self-profile endpoint rejects unauthenticated requests', async (t) => {
    const baseUrl = await startTestServer(t, {
        role: 'EMPLOYEE',
        employeeId: 42,
    })
    const response = await fetch(`${baseUrl}/api/employees/me`)

    assert.equal(response.status, 401)
    assert.deepEqual(await response.json(), {
        success: false,
        message: 'Authentication token is required',
    })
})

test('employee API permits only the authenticated employee profile', async (t) => {
    const baseUrl = await startTestServer(t, {
        role: 'EMPLOYEE',
        employeeId: 42,
    })
    const token = makeToken('EMPLOYEE')
    const headers = { Authorization: `Bearer ${token}` }

    const ownProfile = await fetch(`${baseUrl}/api/employees/42`, { headers })
    assert.equal(ownProfile.status, 200)

    const otherProfile = await fetch(`${baseUrl}/api/employees/43`, { headers })
    assert.equal(otherProfile.status, 403)
    assert.deepEqual(await otherProfile.json(), {
        success: false,
        message: 'Insufficient permissions',
    })
})

test('employee cannot access manager-only employee management', async (t) => {
    const baseUrl = await startTestServer(t, { role: 'EMPLOYEE' })
    const response = await fetch(`${baseUrl}/api/employees`, {
        headers: { Authorization: `Bearer ${makeToken('EMPLOYEE')}` },
    })

    assert.equal(response.status, 403)
})

test('manager cannot assign ADMIN through employee creation', async (t) => {
    const baseUrl = await startTestServer(t, { role: 'MANAGER' })
    const response = await fetch(`${baseUrl}/api/employees`, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${makeToken('MANAGER')}`,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({
            username: 'attempted-admin',
            password: 'valid-password',
            full_name: 'Attempted Admin',
            phone: '1234567890',
            employee_type: 'FULL_TIME',
            start_date: '2026-11-30',
            role: 'ADMIN',
        }),
    })

    assert.equal(response.status, 400)
})

test('manager cannot assign a role through employee updates', async (t) => {
    const baseUrl = await startTestServer(t, { role: 'MANAGER' })
    const response = await fetch(`${baseUrl}/api/employees/42`, {
        method: 'PUT',
        headers: {
            Authorization: `Bearer ${makeToken('MANAGER')}`,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({ role: 'ADMIN' }),
    })

    assert.equal(response.status, 400)
})

test('manager cannot change account status through generic employee updates', async (t) => {
    const baseUrl = await startTestServer(t, { role: 'MANAGER' })
    const response = await fetch(`${baseUrl}/api/employees/42`, {
        method: 'PUT',
        headers: {
            Authorization: `Bearer ${makeToken('MANAGER')}`,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({ account_status: 'LOCKED' }),
    })

    assert.equal(response.status, 400)
})

test('employee and admin cannot use employee account-status actions', async (t) => {
    for (const role of ['EMPLOYEE', 'ADMIN']) {
        const baseUrl = await startTestServer(t, { role })
        const response = await fetch(
            `${baseUrl}/api/employees/42/account-status`,
            {
                method: 'PATCH',
                headers: {
                    Authorization: `Bearer ${makeToken(role)}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({ account_status: 'LOCKED' }),
            },
        )

        assert.equal(response.status, 403)
        assert.deepEqual(await response.json(), {
            success: false,
            message: 'Insufficient permissions',
        })
    }
})

test('manager account-status route rejects invalid IDs and extra or unsupported fields', async (t) => {
    const baseUrl = await startTestServer(t, { role: 'MANAGER' })
    const headers = {
        Authorization: `Bearer ${makeToken('MANAGER')}`,
        'Content-Type': 'application/json',
    }
    const invalidRequests = [
        {
            url: `${baseUrl}/api/employees/nope/account-status`,
            body: { account_status: 'LOCKED' },
        },
        {
            url: `${baseUrl}/api/employees/42/account-status`,
            body: { account_status: 'INACTIVE' },
        },
        {
            url: `${baseUrl}/api/employees/42/account-status`,
            body: { account_status: 'LOCKED', employment_status: 'RESIGNED' },
        },
        {
            url: `${baseUrl}/api/employees/42/account-status`,
            body: {},
        },
    ]

    for (const { url, body } of invalidRequests) {
        const response = await fetch(url, {
            method: 'PATCH',
            headers,
            body: JSON.stringify(body),
        })
        assert.equal(response.status, 400)
    }
})

test('manager account-status route locks an employee through the transactional controller', async (t) => {
    const baseUrl = await startTestServer(t, { role: 'MANAGER' })
    let updatedStatus
    let auditValues
    let committed = false
    t.mock.method(pool, 'getConnection', async () => ({
        async beginTransaction() {},
        async execute(sql, params = []) {
            const statement = sql.replace(/\s+/g, ' ').trim().toLowerCase()
            if (statement.startsWith('select e.employee_id, e.user_id, u.account_status')) {
                return [[{
                    employee_id: 42,
                    user_id: 701,
                    account_status: 'ACTIVE',
                }]]
            }
            if (statement.startsWith('update users set account_status')) {
                updatedStatus = params[0]
                return [{ affectedRows: 1 }]
            }
            if (statement.startsWith('insert into activity_logs')) {
                auditValues = params
                return [{ insertId: 1 }]
            }
            throw new Error(`Unexpected account status route SQL: ${statement}`)
        },
        async commit() {
            committed = true
        },
        async rollback() {},
        release() {},
    }))

    const response = await fetch(
        `${baseUrl}/api/employees/42/account-status`,
        {
            method: 'PATCH',
            headers: {
                Authorization: `Bearer ${makeToken('MANAGER')}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ account_status: 'LOCKED' }),
        },
    )

    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), {
        success: true,
        data: { employee_id: 42, account_status: 'LOCKED' },
    })
    assert.equal(updatedStatus, 'LOCKED')
    assert.equal(committed, true)
    assert.equal(auditValues[0], userIdByRole.MANAGER)
    assert.equal(auditValues[1], 'EMPLOYEE_ACCOUNT_LOCKED')
    assert.equal(auditValues[2], 701)
})

test('manager cannot deactivate a non-EMPLOYEE account through employee deletion', async (t) => {
    const baseUrl = await startTestServer(t, { role: 'MANAGER' })
    let updateAttempted = false
    t.mock.method(pool, 'getConnection', async () => ({
        async beginTransaction() {},
        async rollback() {},
        async commit() {},
        release() {},
        async execute(sql) {
            const statement = sql.replace(/\s+/g, ' ').trim().toLowerCase()
            if (statement.startsWith('select e.employee_id, e.user_id, e.full_name')) {
                return [[]]
            }
            if (statement.startsWith('update ')) {
                updateAttempted = true
            }
            throw new Error(`Unexpected employee delete test SQL: ${statement}`)
        },
    }))

    const response = await fetch(`${baseUrl}/api/employees/99`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${makeToken('MANAGER')}` },
    })

    assert.equal(response.status, 404)
    assert.equal(updateAttempted, false)
})
