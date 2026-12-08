import assert from 'node:assert/strict'
import test from 'node:test'
import express from 'express'
import jwt from 'jsonwebtoken'
import { getJwtConfig } from '../config/jwt.js'
import pool from '../config/db.js'
import attendanceRoutes from './attendanceRoutes.js'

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
            username: 'attendance-route-test',
            role,
            token_type: 'access',
        },
        config.accessSecret,
        { algorithm: 'HS256', expiresIn: '5m' },
    )
}

const startTestServer = async (t) => {
    t.mock.method(pool, 'execute', async (_sql, params = []) => {
        const [userId] = params
        const role = Object.entries(userIdByRole).find(
            ([, id]) => id === userId,
        )?.[0]
        return [
            role
                ? [{
                    user_id: userId,
                    username: `${role.toLowerCase()}-route-test`,
                    role,
                    account_status: 'ACTIVE',
                }]
                : [],
        ]
    })

    const app = express()
    app.use(express.json())
    app.use('/api/attendance', attendanceRoutes)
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

test('attendance routes require authentication', async (t) => {
    const baseUrl = await startTestServer(t)
    const response = await fetch(`${baseUrl}/api/attendance`)
    assert.equal(response.status, 401)
    assert.deepEqual(await response.json(), {
        success: false,
        message: 'Authentication token is required',
    })
})

test('manager can retrieve shop-wide attendance through the shared attendance endpoint', async (t) => {
    const baseUrl = await startTestServer(t)
    const response = await fetch(`${baseUrl}/api/attendance`, {
        headers: { Authorization: `Bearer ${makeToken('MANAGER')}` },
    })

    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), { success: true, data: [] })
})

test('attendance hours aggregation is available only to managers', async (t) => {
    const baseUrl = await startTestServer(t)
    const path =
        `${baseUrl}/api/attendance/hours-summary` +
        '?start_date=2026-03-01&end_date=2026-03-31'
    const managerResponse = await fetch(path, {
        headers: { Authorization: `Bearer ${makeToken('MANAGER')}` },
    })
    assert.equal(managerResponse.status, 200)
    assert.deepEqual((await managerResponse.json()).data.employees, [])

    for (const role of ['EMPLOYEE', 'ADMIN']) {
        const response = await fetch(path, {
            headers: { Authorization: `Bearer ${makeToken(role)}` },
        })
        assert.equal(response.status, 403)
        assert.deepEqual(await response.json(), {
            success: false,
            message: 'Insufficient permissions',
        })
    }

    const invalidPeriod = await fetch(
        `${baseUrl}/api/attendance/hours-summary?start_date=2026-03-31&end_date=2026-03-01`,
        { headers: { Authorization: `Bearer ${makeToken('MANAGER')}` } },
    )
    assert.equal(invalidPeriod.status, 400)
    assert.deepEqual(await invalidPeriod.json(), {
        success: false,
        message: 'Invalid attendance hours period',
    })
})

test('aggregate attendance summary is authenticated and manager-only', async (t) => {
    const baseUrl = await startTestServer(t)
    const path =
        `${baseUrl}/api/attendance/hours-summary` +
        '?start_date=2026-03-01&end_date=2026-03-31&aggregate=true'

    assert.equal((await fetch(path)).status, 401)

    for (const role of ['EMPLOYEE', 'ADMIN']) {
        const response = await fetch(path, {
            headers: { Authorization: `Bearer ${makeToken(role)}` },
        })
        assert.equal(response.status, 403)
    }

    const managerResponse = await fetch(path, {
        headers: { Authorization: `Bearer ${makeToken('MANAGER')}` },
    })
    assert.equal(managerResponse.status, 200)
    assert.deepEqual((await managerResponse.json()).data, {
        period: { start_date: '2026-03-01', end_date: '2026-03-31' },
        regular_working_minutes: 0,
        confirmed_overtime_minutes: 0,
        attendance_record_count: 0,
        confirmed_overtime_record_count: 0,
        warnings: [],
    })
})

test('manager cannot call employee-only check-in and check-out routes', async (t) => {
    const token = makeToken('MANAGER')
    const baseUrl = await startTestServer(t)
    for (const path of ['/check-in', '/check-out']) {
        const response = await fetch(`${baseUrl}/api/attendance${path}`, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${token}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(path === '/check-in' ? { shift_id: 1 } : {}),
        })
        assert.equal(response.status, 403)
        assert.deepEqual(await response.json(), {
            success: false,
            message: 'Insufficient permissions',
        })
    }
})

test('admin cannot access shop attendance routes', async (t) => {
    const token = makeToken('ADMIN')
    const baseUrl = await startTestServer(t)
    const response = await fetch(`${baseUrl}/api/attendance`, {
        headers: { Authorization: `Bearer ${token}` },
    })

    assert.equal(response.status, 403)
    assert.deepEqual(await response.json(), {
        success: false,
        message: 'Insufficient permissions',
    })
})

test('attendance routes reject invalid bodies and date filters before accessing the database', async (t) => {
    const employeeToken = makeToken('EMPLOYEE')
    const managerToken = makeToken('MANAGER')
    const baseUrl = await startTestServer(t)
    const invalidCheckIn = await fetch(
        `${baseUrl}/api/attendance/check-in`,
        {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${employeeToken}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ shift_id: 0 }),
        },
    )
    assert.equal(invalidCheckIn.status, 400)
    assert.deepEqual(await invalidCheckIn.json(), {
        success: false,
        message: 'Invalid attendance check-in data',
    })

    const invalidCheckOut = await fetch(
        `${baseUrl}/api/attendance/check-out`,
        {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${employeeToken}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ employee_id: 12 }),
        },
    )
    assert.equal(invalidCheckOut.status, 400)
    assert.deepEqual(await invalidCheckOut.json(), {
        success: false,
        message: 'Check-out does not accept request fields',
    })

    const invalidDate = await fetch(
        `${baseUrl}/api/attendance?start_date=2026-02-29`,
        { headers: { Authorization: `Bearer ${managerToken}` } },
    )
    assert.equal(invalidDate.status, 400)
    assert.deepEqual(await invalidDate.json(), {
        success: false,
        message: 'Invalid attendance filters',
    })
})

test('attendance correction routes enforce employee and manager roles', async (t) => {
    const employeeToken = makeToken('EMPLOYEE')
    const managerToken = makeToken('MANAGER')
    const baseUrl = await startTestServer(t)

    const managerSubmit = await fetch(
        `${baseUrl}/api/attendance/corrections`,
        {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${managerToken}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                attendance_id: 12,
                check_in: '2026-11-20T08:00:00+07:00',
                reason: 'Correction',
            }),
        },
    )
    assert.equal(managerSubmit.status, 403)

    const employeeReview = await fetch(
        `${baseUrl}/api/attendance/corrections/12/approve`,
        {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${employeeToken}`,
                'Content-Type': 'application/json',
            },
            body: '{}',
        },
    )
    assert.equal(employeeReview.status, 403)

    const invalidSubmission = await fetch(
        `${baseUrl}/api/attendance/corrections`,
        {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${employeeToken}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ attendance_id: 12, reason: 'Missing timestamp' }),
        },
    )
    assert.equal(invalidSubmission.status, 400)

    const employeeAudit = await fetch(
        `${baseUrl}/api/attendance/corrections/audit`,
        { headers: { Authorization: `Bearer ${employeeToken}` } },
    )
    assert.equal(employeeAudit.status, 403)

    const managerAudit = await fetch(
        `${baseUrl}/api/attendance/corrections/audit`,
        { headers: { Authorization: `Bearer ${managerToken}` } },
    )
    assert.equal(managerAudit.status, 200)
})
