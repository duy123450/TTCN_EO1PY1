import assert from 'node:assert/strict'
import test from 'node:test'
import jwt from 'jsonwebtoken'
import pool from '../config/db.js'
import { getJwtConfig } from '../config/jwt.js'
import { authenticateToken } from './authMiddleware.js'

const makeToken = (role = 'MANAGER') =>
    jwt.sign(
        {
            user_id: 501,
            username: 'token-user',
            role,
            token_type: 'access',
        },
        getJwtConfig().accessSecret,
        { algorithm: 'HS256', expiresIn: '5m' },
    )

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

const makeRequest = (token) => ({
    get: () => `Bearer ${token}`,
})

test('authentication uses the current database role instead of a stale token role', async (t) => {
    t.mock.method(pool, 'execute', async () => [[{
        user_id: 501,
        username: 'current-user',
        role: 'EMPLOYEE',
        account_status: 'ACTIVE',
    }]])
    const request = makeRequest(makeToken('MANAGER'))
    const response = makeResponse()
    let nextCalled = false

    await authenticateToken(request, response, () => {
        nextCalled = true
    })

    assert.equal(nextCalled, true)
    assert.deepEqual(request.user, {
        user_id: 501,
        username: 'current-user',
        role: 'EMPLOYEE',
    })
})

test('authentication rejects accounts that are no longer active', async (t) => {
    t.mock.method(pool, 'execute', async () => [[{
        user_id: 501,
        username: 'inactive-user',
        role: 'MANAGER',
        account_status: 'INACTIVE',
    }]])
    const response = makeResponse()
    let nextCalled = false

    await authenticateToken(makeRequest(makeToken()), response, () => {
        nextCalled = true
    })

    assert.equal(nextCalled, false)
    assert.equal(response.statusCode, 401)
    assert.deepEqual(response.body, {
        success: false,
        message: 'Invalid or expired authentication token',
    })
})

test('authentication rejects locked accounts', async (t) => {
    t.mock.method(pool, 'execute', async () => [[{
        user_id: 501,
        username: 'locked-user',
        role: 'EMPLOYEE',
        account_status: 'LOCKED',
    }]])
    const response = makeResponse()
    let nextCalled = false

    await authenticateToken(makeRequest(makeToken('EMPLOYEE')), response, () => {
        nextCalled = true
    })

    assert.equal(nextCalled, false)
    assert.equal(response.statusCode, 401)
    assert.deepEqual(response.body, {
        success: false,
        message: 'Invalid or expired authentication token',
    })
})

test('authentication returns an explicit server error when the user lookup fails', async (t) => {
    t.mock.method(pool, 'execute', async () => {
        throw new Error('database unavailable')
    })
    const response = makeResponse()

    await authenticateToken(makeRequest(makeToken()), response, () => {})

    assert.equal(response.statusCode, 500)
    assert.deepEqual(response.body, {
        success: false,
        message: 'Failed to authenticate request',
    })
})
