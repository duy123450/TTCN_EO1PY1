import assert from 'node:assert/strict'
import test from 'node:test'
import express from 'express'
import jwt from 'jsonwebtoken'
import { getJwtConfig } from '../config/jwt.js'
import pool from '../config/db.js'
import overtimeRequestRoutes from './overtimeRequestRoutes.js'

const userIdByRole = {
    EMPLOYEE: 901,
    MANAGER: 902,
    ADMIN: 903,
}

const makeToken = (role) => {
    const config = getJwtConfig()
    return jwt.sign(
        {
            user_id: userIdByRole[role],
            username: `${role.toLowerCase()}-overtime-route-test`,
            role,
            token_type: 'access',
        },
        config.accessSecret,
        { algorithm: 'HS256', expiresIn: '5m' },
    )
}

const startTestServer = async (t) => {
    t.mock.method(pool, 'execute', async (sql, params = []) => {
        const statement = sql.replace(/\s+/g, ' ').trim().toLowerCase()
        if (statement.startsWith('select user_id, username, role')) {
            const userId = params[0]
            const role = Object.entries(userIdByRole).find(
                ([, id]) => id === userId,
            )?.[0]
            return [
                role
                    ? [{
                        user_id: userId,
                        username: `${role.toLowerCase()}-overtime-route-test`,
                        role,
                        account_status: 'ACTIVE',
                    }]
                    : [],
            ]
        }
        if (statement.startsWith('select e.employee_id from employees')) {
            return [[{ employee_id: 14 }]]
        }
        if (statement.startsWith('select r.request_id')) return [[]]
        return [[]]
    })

    const app = express()
    app.use(express.json())
    app.use('/api/overtime-requests', overtimeRequestRoutes)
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
    return `http://127.0.0.1:${server.address().port}/api/overtime-requests`
}

test('overtime routes require authentication and enforce roles', async (t) => {
    const baseUrl = await startTestServer(t)
    const employeeToken = makeToken('EMPLOYEE')
    const managerToken = makeToken('MANAGER')

    const unauthenticated = await fetch(baseUrl)
    const managerSubmit = await fetch(baseUrl, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${managerToken}`,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({
            start_time: '2026-03-10T18:00',
            end_time: '2026-03-10T19:00',
            reason: 'Extra work',
        }),
    })
    const employeeManagerList = await fetch(baseUrl, {
        headers: { Authorization: `Bearer ${employeeToken}` },
    })
    const employeeReview = await fetch(`${baseUrl}/51/approve`, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${employeeToken}`,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({ confirmed_minutes: 60 }),
    })

    assert.equal(unauthenticated.status, 401)
    assert.equal(managerSubmit.status, 403)
    assert.equal(employeeManagerList.status, 403)
    assert.equal(employeeReview.status, 403)
})

test('overtime routes reject malformed intervals, IDs, filters, and employee impersonation fields', async (t) => {
    const baseUrl = await startTestServer(t)
    const employeeToken = makeToken('EMPLOYEE')
    const managerToken = makeToken('MANAGER')
    const headers = {
        Authorization: `Bearer ${employeeToken}`,
        'Content-Type': 'application/json',
    }

    for (const body of [
        {
            start_time: '2026-03-10T22:00',
            end_time: '2026-03-10T22:00',
            reason: 'Zero duration',
        },
        {
            start_time: '2026-03-11T01:00',
            end_time: '2026-03-10T22:00',
            reason: 'Reversed',
        },
        {
            start_time: '2026-03-10T18:00',
            end_time: '2026-03-10T19:00',
            reason: 'Impersonation',
            employee_id: 999,
        },
    ]) {
        const response = await fetch(baseUrl, {
            method: 'POST',
            headers,
            body: JSON.stringify(body),
        })
        assert.equal(response.status, 400)
    }

    const malformedId = await fetch(`${baseUrl}/not-an-id/approve`, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${makeToken('MANAGER')}`,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({ confirmed_minutes: 60 }),
    })
    const malformedFilter = await fetch(`${baseUrl}/me?status=UNKNOWN`, {
        headers,
    })
    const managerMissingMinutes = await fetch(`${baseUrl}/51/approve`, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${managerToken}`,
            'Content-Type': 'application/json',
        },
        body: '{}',
    })

    assert.equal(malformedId.status, 400)
    assert.equal(malformedFilter.status, 400)
    assert.equal(managerMissingMinutes.status, 400)
})

test('approved overtime endpoint permits employee and manager roles only', async (t) => {
    const baseUrl = await startTestServer(t)
    const employeeResponse = await fetch(`${baseUrl}/approved`, {
        headers: { Authorization: `Bearer ${makeToken('EMPLOYEE')}` },
    })
    const managerResponse = await fetch(`${baseUrl}/approved`, {
        headers: { Authorization: `Bearer ${makeToken('MANAGER')}` },
    })
    const adminResponse = await fetch(`${baseUrl}/approved`, {
        headers: { Authorization: `Bearer ${makeToken('ADMIN')}` },
    })

    assert.equal(employeeResponse.status, 200)
    assert.equal(managerResponse.status, 200)
    assert.equal(adminResponse.status, 403)
})
