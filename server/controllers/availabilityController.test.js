import assert from 'node:assert/strict'
import test from 'node:test'
import pool from '../config/db.js'
import { getAvailability } from './availabilityController.js'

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

test('manager availability queries exclude non-EMPLOYEE accounts', async (t) => {
    let query
    t.mock.method(pool, 'execute', async (sql, params) => {
        query = {
            statement: sql.replace(/\s+/g, ' ').trim().toLowerCase(),
            params,
        }
        return [[]]
    })
    const response = makeResponse()

    await getAvailability(
        {
            user: { user_id: 20, role: 'MANAGER' },
            validated: {
                query: { week_start: '2026-11-30', employee_id: 99 },
            },
        },
        response,
    )

    assert.equal(response.statusCode, 200)
    assert.match(query.statement, /employee_id in \(/)
    assert.match(query.statement, /u\.role = 'employee'/)
    assert.deepEqual(query.params, ['2026-11-30', 99])
})
