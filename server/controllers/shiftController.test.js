import assert from 'node:assert/strict'
import test from 'node:test'
import pool from '../config/db.js'
import { createShift, getShifts } from './shiftController.js'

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

test('manager cannot assign a shift to an ADMIN employee record', async (t) => {
    let rolledBack = false
    let insertedShift = false
    const connection = {
        async beginTransaction() {},
        async commit() {},
        async rollback() {
            rolledBack = true
        },
        release() {},
        async execute(sql) {
            const statement = sql.replace(/\s+/g, ' ').trim().toLowerCase()
            if (statement.startsWith('select e.employee_id, e.employment_status')) {
                return [[{
                    employee_id: 10,
                    employment_status: 'ACTIVE',
                    account_status: 'ACTIVE',
                    user_role: 'ADMIN',
                }]]
            }
            if (statement.startsWith('insert into shifts')) {
                insertedShift = true
            }
            throw new Error(`Unexpected shift test SQL: ${statement}`)
        },
    }
    t.mock.method(pool, 'getConnection', async () => connection)
    const response = makeResponse()

    await createShift(
        {
            validated: {
                body: {
                    employee_id: 10,
                    work_date: '2026-11-30',
                    start_time: '09:00',
                    end_time: '17:00',
                },
            },
        },
        response,
    )

    assert.equal(response.statusCode, 404)
    assert.equal(rolledBack, true)
    assert.equal(insertedShift, false)
})

test('manager schedule queries exclude non-EMPLOYEE accounts', async (t) => {
    let query
    t.mock.method(pool, 'execute', async (sql, params) => {
        query = {
            statement: sql.replace(/\s+/g, ' ').trim().toLowerCase(),
            params,
        }
        return [[]]
    })
    const response = makeResponse()

    await getShifts(
        {
            user: { user_id: 20, role: 'MANAGER' },
            validated: {
                query: {
                    week_start: '2026-11-30',
                    week_end: '2026-12-06',
                },
            },
        },
        response,
    )

    assert.equal(response.statusCode, 200)
    assert.match(query.statement, /employee_id in \(/)
    assert.match(query.statement, /u\.role = 'employee'/)
    assert.deepEqual(query.params, ['2026-11-30', '2026-12-06'])
})
