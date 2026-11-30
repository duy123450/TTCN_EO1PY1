import assert from 'node:assert/strict'
import test from 'node:test'
import express from 'express'
import jwt from 'jsonwebtoken'
import pool from '../config/db.js'
import { getJwtConfig } from '../config/jwt.js'
import availabilityRoutes from './availabilityRoutes.js'
import shiftRoutes from './shiftRoutes.js'

const userIdByRole = {
    EMPLOYEE: 701,
    MANAGER: 702,
    ADMIN: 703,
}

const makeToken = (role) =>
    jwt.sign(
        {
            user_id: userIdByRole[role],
            username: `${role.toLowerCase()}-scheduling-route-test`,
            role,
            token_type: 'access',
        },
        getJwtConfig().accessSecret,
        { algorithm: 'HS256', expiresIn: '5m' },
    )

const startTestServer = async (t, { captureQueries = [] } = {}) => {
    t.mock.method(pool, 'execute', async (sql, params = []) => {
        const statement = sql.replace(/\s+/g, ' ').trim().toLowerCase()
        if (
            statement.startsWith(
                'select user_id, username, role, account_status',
            )
        ) {
            const role = Object.entries(userIdByRole).find(
                ([, userId]) => userId === params[0],
            )?.[0]
            return [
                role
                    ? [{
                        user_id: params[0],
                        username: `${role.toLowerCase()}-route-test`,
                        role,
                        account_status: 'ACTIVE',
                    }]
                    : [],
            ]
        }

        captureQueries.push({ statement, params })
        if (statement.startsWith('select e.employee_id from employees e')) {
            return [[{ employee_id: 42 }]]
        }
        if (statement.startsWith('select availability_id')) {
            return [[{ availability_id: 1, employee_id: 42 }]]
        }
        if (statement.startsWith('select shift_id')) {
            return [[{ shift_id: 3, employee_id: 42, shift_status: 'PUBLISHED' }]]
        }
        if (statement.startsWith('select is_published')) {
            return [[{ is_published: 1 }]]
        }
        throw new Error(`Unexpected scheduling route SQL: ${statement}`)
    })

    const app = express()
    app.use(express.json())
    app.use('/api/availability', availabilityRoutes)
    app.use('/api/shifts', shiftRoutes)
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

const request = (baseUrl, path, { role, ...options } = {}) => {
    const headers = new Headers(options.headers)
    if (role) headers.set('Authorization', `Bearer ${makeToken(role)}`)
    return fetch(`${baseUrl}${path}`, { ...options, headers })
}

test('availability and shift APIs require authentication', async (t) => {
    const baseUrl = await startTestServer(t)
    const requests = [
        ['/api/availability?week_start=2026-11-30', 'GET'],
        ['/api/availability/me', 'PUT'],
        ['/api/shifts?week_start=2026-11-30&week_end=2026-12-06', 'GET'],
        ['/api/shifts', 'POST'],
        ['/api/shifts/publish', 'POST'],
    ]

    for (const [path, method] of requests) {
        const response = await request(baseUrl, path, { method })
        assert.equal(response.status, 401, `${method} ${path}`)
    }
})

test('only employees may submit availability and only managers may manage shifts', async (t) => {
    const baseUrl = await startTestServer(t)

    const employeeAvailability = await request(
        baseUrl,
        '/api/availability/me',
        {
            role: 'EMPLOYEE',
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({}),
        },
    )
    assert.equal(employeeAvailability.status, 400)

    for (const role of ['MANAGER', 'ADMIN']) {
        const response = await request(baseUrl, '/api/availability/me', {
            role,
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({}),
        })
        assert.equal(response.status, 403)
    }

    const managerEndpoints = [
        ['/api/shifts', 'POST', {}],
        ['/api/shifts/publish', 'POST', {}],
        ['/api/shifts/0', 'PUT', {}],
        ['/api/shifts/0/cancel', 'PATCH', {}],
    ]
    for (const [path, method, body] of managerEndpoints) {
        const managerResponse = await request(baseUrl, path, {
            role: 'MANAGER',
            method,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
        })
        assert.equal(managerResponse.status, 400, `MANAGER ${method} ${path}`)

        for (const role of ['EMPLOYEE', 'ADMIN']) {
            const response = await request(baseUrl, path, {
                role,
                method,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body),
            })
            assert.equal(response.status, 403, `${role} ${method} ${path}`)
        }
    }
})

test('employee schedule reads ignore client-supplied employee IDs', async (t) => {
    const queries = []
    const baseUrl = await startTestServer(t, { captureQueries: queries })
    const tokenRole = 'EMPLOYEE'

    const availability = await request(
        baseUrl,
        '/api/availability?week_start=2026-11-30&employee_id=999',
        { role: tokenRole },
    )
    assert.equal(availability.status, 200)
    assert.deepEqual((await availability.json()).data, [
        { availability_id: 1, employee_id: 42 },
    ])

    const shifts = await request(
        baseUrl,
        '/api/shifts?week_start=2026-11-30&week_end=2026-12-06&employee_id=999',
        { role: tokenRole },
    )
    assert.equal(shifts.status, 200)
    assert.deepEqual((await shifts.json()).data, [
        { shift_id: 3, employee_id: 42, shift_status: 'PUBLISHED' },
    ])

    const availabilityQuery = queries.find(({ statement }) =>
        statement.startsWith('select availability_id'),
    )
    const shiftQuery = queries.find(({ statement }) =>
        statement.startsWith('select shift_id'),
    )
    assert.match(availabilityQuery.statement, /employee_id = \?/)
    assert.deepEqual(availabilityQuery.params, ['2026-11-30', 42])
    assert.match(shiftQuery.statement, /employee_id = \?/)
    assert.match(shiftQuery.statement, /shift_status = 'published'/)
    assert.deepEqual(shiftQuery.params, ['2026-11-30', '2026-12-06', 42])
})
