import assert from 'node:assert/strict'
import test from 'node:test'
import express from 'express'
import jwt from 'jsonwebtoken'
import pool from '../config/db.js'
import { getJwtConfig } from '../config/jwt.js'
import shiftExchangeRoutes from './shiftExchangeRoutes.js'

const userIdByRole = {
    EMPLOYEE: 701,
    MANAGER: 702,
    ADMIN: 703,
}

const makeToken = (role) =>
    jwt.sign(
        {
            user_id: userIdByRole[role],
            username: `${role.toLowerCase()}-exchange-route-test`,
            role,
            token_type: 'access',
        },
        getJwtConfig().accessSecret,
        { algorithm: 'HS256', expiresIn: '5m' },
    )

const startTestServer = async (t) => {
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
                          username: `${role.toLowerCase()}-test`,
                          role,
                          account_status: 'ACTIVE',
                      }]
                    : [],
            ]
        }
        throw new Error(`Unexpected exchange route SQL: ${statement}`)
    })

    const app = express()
    app.use(express.json())
    app.use('/api/shift-exchanges', shiftExchangeRoutes)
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

test('shift exchange routes require authentication and EMPLOYEE role', async (t) => {
    const baseUrl = await startTestServer(t)

    const unauthenticated = await request(
        baseUrl,
        '/api/shift-exchanges?week_start=2026-12-07&week_end=2026-12-13',
    )
    assert.equal(unauthenticated.status, 401)

    for (const role of ['MANAGER', 'ADMIN']) {
        const response = await request(
            baseUrl,
            '/api/shift-exchanges',
            {
                role,
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    shift_id: 1,
                    start_time: '09:00',
                    end_time: '10:00',
                }),
            },
        )
        assert.equal(response.status, 403, `${role} must not create exchanges`)
    }
})

test('exchange API rejects employee identity supplied by the client', async (t) => {
    const baseUrl = await startTestServer(t)
    const response = await request(baseUrl, '/api/shift-exchanges', {
        role: 'EMPLOYEE',
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            shift_id: 1,
            employee_id: 999,
            start_time: '09:00',
            end_time: '10:00',
        }),
    })

    assert.equal(response.status, 400)
    assert.match((await response.json()).message, /không hợp lệ/i)
})
