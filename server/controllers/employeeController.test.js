import assert from 'node:assert/strict'
import test from 'node:test'
import pool from '../config/db.js'
import { getEmployees } from './employeeController.js'

test('employee listing limits manager-visible accounts to EMPLOYEE role', async (t) => {
    let query
    t.mock.method(pool, 'query', async (sql) => {
        query = sql.replace(/\s+/g, ' ').trim().toLowerCase()
        return [[]]
    })
    const response = {
        statusCode: 200,
        status(code) {
            this.statusCode = code
            return this
        },
        json(body) {
            this.body = body
            return this
        },
    }

    await getEmployees({}, response)

    assert.equal(response.statusCode, 200)
    assert.match(query, /where u\.role = 'employee'/)
})
