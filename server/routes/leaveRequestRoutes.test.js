import assert from 'node:assert/strict'
import test from 'node:test'
import express from 'express'
import jwt from 'jsonwebtoken'
import { getJwtConfig } from '../config/jwt.js'
import pool from '../config/db.js'
import leaveRequestRoutes from './leaveRequestRoutes.js'

const users = {
    EMPLOYEE: 901,
    MANAGER: 902,
    ADMIN: 903,
}

const makeToken = (role) => {
    const config = getJwtConfig()
    return jwt.sign(
        {
            user_id: users[role],
            username: `${role.toLowerCase()}-leave-route-test`,
            role,
            token_type: 'access',
        },
        config.accessSecret,
        { algorithm: 'HS256', expiresIn: '5m' },
    )
}

const startTestServer = async (t, routeExecute = async () => [[], []]) => {
    const executeCalls = []
    t.mock.method(pool, 'execute', async (sql, params = []) => {
        const statement = sql.replace(/\s+/g, ' ').trim().toLowerCase()
        executeCalls.push({ statement, params })
        if (statement.startsWith('select user_id, username, role')) {
            const userId = params[0]
            const role = Object.entries(users).find(([, id]) => id === userId)?.[0]
            return [
                role
                    ? [{
                        user_id: userId,
                        username: `${role.toLowerCase()}-leave-route-test`,
                        role,
                        account_status: 'ACTIVE',
                    }]
                    : [],
            ]
        }
        return routeExecute(sql, params)
    })

    const app = express()
    app.use(express.json())
    app.use('/api/leave-requests', leaveRequestRoutes)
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
        baseUrl: `http://127.0.0.1:${server.address().port}/api/leave-requests`,
        executeCalls,
    }
}

test('leave request routes require authentication', async (t) => {
    const { baseUrl } = await startTestServer(t)
    const response = await fetch(baseUrl)

    assert.equal(response.status, 401)
    assert.deepEqual(await response.json(), {
        success: false,
        message: 'Authentication token is required',
    })
})

test('leave request routes enforce employee and manager roles', async (t) => {
    const { baseUrl } = await startTestServer(t)
    const employeeToken = makeToken('EMPLOYEE')
    const managerToken = makeToken('MANAGER')

    const managerSubmit = await fetch(baseUrl, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${managerToken}`,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({
            start_date: '2026-11-20',
            end_date: '2026-11-20',
            reason: 'Reason',
        }),
    })
    const employeeList = await fetch(baseUrl, {
        headers: { Authorization: `Bearer ${employeeToken}` },
    })
    const employeeReview = await fetch(`${baseUrl}/51/approve`, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${employeeToken}`,
            'Content-Type': 'application/json',
        },
        body: '{}',
    })
    const managerOwnList = await fetch(`${baseUrl}/me`, {
        headers: { Authorization: `Bearer ${managerToken}` },
    })

    assert.equal(managerSubmit.status, 403)
    assert.equal(employeeList.status, 403)
    assert.equal(employeeReview.status, 403)
    assert.equal(managerOwnList.status, 403)
})

test('invalid leave submissions and employee ID query filters are rejected before business queries', async (t) => {
    const { baseUrl, executeCalls } = await startTestServer(t)
    const token = makeToken('EMPLOYEE')
    const invalidSubmissions = [
        {
            start_date: '2026-11-21',
            end_date: '2026-11-20',
            reason: 'Reversed period',
        },
        {
            start_date: '2026-11-20',
            end_date: '2026-11-20',
            reason: 'Reason',
            employee_id: 999,
        },
        {
            start_date: '2026-11-20',
            end_date: '2026-11-20',
            reason: '   ',
        },
    ]

    for (const body of invalidSubmissions) {
        const response = await fetch(baseUrl, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${token}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(body),
        })
        assert.equal(response.status, 400)
    }

    const historyResponse = await fetch(`${baseUrl}/me?employee_id=999`, {
        headers: { Authorization: `Bearer ${token}` },
    })
    assert.equal(historyResponse.status, 400)
    assert.equal(
        executeCalls.filter((call) =>
            call.statement.startsWith('insert into requests'),
        ).length,
        0,
    )
})

test('employee submission uses the authenticated account and persists a pending request', async (t) => {
    const { baseUrl, executeCalls } = await startTestServer(
        t,
        async (sql, params) => {
            const statement = sql.replace(/\s+/g, ' ').trim().toLowerCase()
            if (statement.startsWith('select employee_id from employees')) {
                assert.deepEqual(params, [users.EMPLOYEE])
                return [[{ employee_id: 14 }]]
            }
            if (statement.startsWith('insert into requests')) {
                return [{ insertId: 61 }]
            }
            throw new Error(`Unexpected SQL in route test: ${statement}`)
        },
    )
    const response = await fetch(baseUrl, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${makeToken('EMPLOYEE')}`,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({
            start_date: '2026-11-20',
            end_date: '2026-11-21',
            reason: 'Personal leave',
        }),
    })
    const body = await response.json()

    assert.equal(response.status, 201)
    assert.equal(body.data.employee_id, 14)
    assert.equal(body.data.request_id, 61)
    assert.equal(body.data.status, 'PENDING')
    assert.equal(
        executeCalls.some((call) => call.params.includes(999)),
        false,
    )
})

test('manager list route returns store leave requests from the backend', async (t) => {
    const expectedRequest = {
        request_id: 61,
        employee_id: 14,
        request_type: 'LEAVE',
        status: 'PENDING',
    }
    const { baseUrl } = await startTestServer(t, async (sql) => {
        assert.match(sql, /employee_user\.role = 'EMPLOYEE'/i)
        assert.match(sql, /r\.request_type = 'LEAVE'/i)
        return [[expectedRequest]]
    })
    const response = await fetch(`${baseUrl}?status=PENDING`, {
        headers: { Authorization: `Bearer ${makeToken('MANAGER')}` },
    })
    const body = await response.json()

    assert.equal(response.status, 200)
    assert.deepEqual(body.data, [expectedRequest])
})
