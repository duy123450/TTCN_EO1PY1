import assert from 'node:assert/strict'
import test from 'node:test'
import pool from '../config/db.js'
import {
    getAvailability,
    replaceMyAvailability,
} from './availabilityController.js'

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
    const queries = []
    t.mock.method(pool, 'execute', async (sql, params) => {
        queries.push({
            statement: sql.replace(/\s+/g, ' ').trim().toLowerCase(),
            params,
        })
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
    assert.match(queries[0].statement, /employee_id in \(/)
    assert.match(queries[0].statement, /u\.role = 'employee'/)
    assert.deepEqual(queries[0].params, ['2026-11-30', 99])
    assert.equal(response.body.meta.is_locked, false)
})

test('employee availability retrieval is scoped to the authenticated employee', async (t) => {
    const statements = []
    t.mock.method(pool, 'execute', async (sql, params) => {
        const statement = sql.replace(/\s+/g, ' ').trim().toLowerCase()
        statements.push({ statement, params })
        if (statement.startsWith('select e.employee_id from employees e')) {
            return [[{ employee_id: 42 }]]
        }
        if (statement.startsWith('select availability_id')) {
            return [[{ availability_id: 3, employee_id: 42 }]]
        }
        if (statement.startsWith('select is_published')) {
            return [[{ is_published: 0 }]]
        }
        throw new Error(`Unexpected availability test SQL: ${statement}`)
    })
    const response = makeResponse()

    await getAvailability(
        {
            user: { user_id: 601, role: 'EMPLOYEE' },
            validated: { query: { week_start: '2026-11-30' } },
        },
        response,
    )

    assert.equal(response.statusCode, 200)
    assert.deepEqual(response.body.data, [{ availability_id: 3, employee_id: 42 }])
    assert.equal(response.body.meta.is_locked, false)
    const availabilityQuery = statements.find(({ statement }) =>
        statement.startsWith('select availability_id'),
    )
    assert.match(availabilityQuery.statement, /employee_id = \?/)
    assert.deepEqual(availabilityQuery.params, ['2026-11-30', 42])
})

test('availability replacement persists multiple intervals and OFF days', async (t) => {
    let insertedValues
    let committed = false
    const connection = {
        async beginTransaction() {},
        async commit() {
            committed = true
        },
        async rollback() {
            assert.fail('Valid availability must not roll back')
        },
        release() {},
        async execute(sql, params) {
            const statement = sql.replace(/\s+/g, ' ').trim().toLowerCase()
            if (statement.startsWith('select e.employee_id from employees e')) {
                return [[{ employee_id: 42 }]]
            }
            if (statement.startsWith('insert ignore into weekly_schedules')) {
                return [{ affectedRows: 1 }]
            }
            if (statement.startsWith('select is_published')) {
                return [[{ is_published: 0 }]]
            }
            if (statement.startsWith('delete from availability')) {
                return [{ affectedRows: 0 }]
            }
            if (statement.startsWith('insert into availability')) {
                insertedValues = params
                return [{ affectedRows: 3 }]
            }
            if (statement.startsWith('select availability_id')) {
                return [[
                    { availability_id: 1, day_of_week: 1, is_off: 0 },
                    { availability_id: 2, day_of_week: 1, is_off: 0 },
                    { availability_id: 3, day_of_week: 2, is_off: 1 },
                ]]
            }
            throw new Error(`Unexpected availability test SQL: ${statement}`)
        },
    }
    t.mock.method(pool, 'getConnection', async () => connection)
    const response = makeResponse()

    await replaceMyAvailability(
        {
            user: { user_id: 601, role: 'EMPLOYEE' },
            validated: {
                body: {
                    week_start: '2026-11-30',
                    availability: [
                        {
                            day_of_week: 1,
                            start_time: '09:00:00',
                            end_time: '12:00:00',
                            is_off: false,
                        },
                        {
                            day_of_week: 1,
                            start_time: '13:00:00',
                            end_time: '17:00:00',
                            is_off: false,
                        },
                        {
                            day_of_week: 2,
                            start_time: null,
                            end_time: null,
                            is_off: true,
                        },
                    ],
                },
            },
        },
        response,
    )

    assert.equal(response.statusCode, 200)
    assert.equal(committed, true)
    assert.equal(insertedValues.length, 18)
    assert.equal(insertedValues[0], 42)
    assert.equal(insertedValues[6], 42)
    assert.equal(insertedValues[12], 42)
    assert.equal(response.body.data.length, 3)
})

test('availability replacement is rejected after the week is published', async (t) => {
    let deleted = false
    let rolledBack = false
    const connection = {
        async beginTransaction() {},
        async commit() {
            assert.fail('Locked availability must not commit')
        },
        async rollback() {
            rolledBack = true
        },
        release() {},
        async execute(sql) {
            const statement = sql.replace(/\s+/g, ' ').trim().toLowerCase()
            if (statement.startsWith('select e.employee_id from employees e')) {
                return [[{ employee_id: 42 }]]
            }
            if (statement.startsWith('insert ignore into weekly_schedules')) {
                return [{ affectedRows: 0 }]
            }
            if (statement.startsWith('select is_published')) {
                return [[{ is_published: 1 }]]
            }
            if (statement.startsWith('delete from availability')) {
                deleted = true
            }
            throw new Error(`Unexpected availability test SQL: ${statement}`)
        },
    }
    t.mock.method(pool, 'getConnection', async () => connection)
    const response = makeResponse()

    await replaceMyAvailability(
        {
            user: { user_id: 601, role: 'EMPLOYEE' },
            validated: {
                body: { week_start: '2026-11-30', availability: [] },
            },
        },
        response,
    )

    assert.equal(response.statusCode, 409)
    assert.equal(rolledBack, true)
    assert.equal(deleted, false)
})
