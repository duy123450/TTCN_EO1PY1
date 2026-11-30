import assert from 'node:assert/strict'
import test from 'node:test'
import pool from '../config/db.js'
import {
    createShift,
    getShiftById,
    getShifts,
    publishShifts,
    updateShift,
} from './shiftController.js'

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
    const queries = []
    t.mock.method(pool, 'execute', async (sql, params) => {
        queries.push({
            statement: sql.replace(/\s+/g, ' ').trim().toLowerCase(),
            params,
        })
        if (queries.length === 2) {
            return [[{ is_published: 1 }]]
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
    assert.match(queries[0].statement, /employee_id in \(/)
    assert.match(queries[0].statement, /u\.role = 'employee'/)
    assert.deepEqual(queries[0].params, ['2026-11-30', '2026-12-06'])
    assert.equal(response.body.meta.is_published, true)
})

test('employee schedule retrieval is scoped to the authenticated employee and published shifts', async (t) => {
    const queries = []
    t.mock.method(pool, 'execute', async (sql, params) => {
        const statement = sql.replace(/\s+/g, ' ').trim().toLowerCase()
        queries.push({ statement, params })
        if (statement.startsWith('select e.employee_id from employees e')) {
            return [[{ employee_id: 42 }]]
        }
        if (statement.startsWith('select shift_id')) {
            return [[{ shift_id: 9, employee_id: 42, shift_status: 'PUBLISHED' }]]
        }
        if (statement.startsWith('select is_published')) {
            return [[{ is_published: 1 }]]
        }
        throw new Error(`Unexpected shift test SQL: ${statement}`)
    })
    const response = makeResponse()

    await getShifts(
        {
            user: { user_id: 601, role: 'EMPLOYEE' },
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
    assert.deepEqual(response.body.data, [
        { shift_id: 9, employee_id: 42, shift_status: 'PUBLISHED' },
    ])
    assert.equal(response.body.meta.is_published, true)
    assert.match(queries[1].statement, /employee_id = \?/)
    assert.match(queries[1].statement, /shift_status = 'published'/)
    assert.match(queries[1].statement, /exists \(\s*select 1\s*from weekly_schedules/)
    assert.deepEqual(queries[1].params, ['2026-11-30', '2026-12-06', 42])
})

test('employee schedule retrieval excludes published-status shifts from unpublished weeks', async (t) => {
    const queries = []
    t.mock.method(pool, 'execute', async (sql, params) => {
        const statement = sql.replace(/\s+/g, ' ').trim().toLowerCase()
        queries.push({ statement, params })
        if (statement.startsWith('select e.employee_id from employees e')) {
            return [[{ employee_id: 42 }]]
        }
        if (statement.startsWith('select shift_id')) {
            return [[]]
        }
        if (statement.startsWith('select is_published')) {
            return [[{ is_published: 0 }]]
        }
        throw new Error(`Unexpected shift test SQL: ${statement}`)
    })
    const response = makeResponse()

    await getShifts(
        {
            user: { user_id: 601, role: 'EMPLOYEE' },
            validated: {
                query: {
                    week_start: '2026-12-07',
                    week_end: '2026-12-13',
                },
            },
        },
        response,
    )

    assert.equal(response.statusCode, 200)
    assert.deepEqual(response.body.data, [])
    assert.equal(response.body.meta.is_published, false)
    assert.match(queries[1].statement, /exists \(\s*select 1\s*from weekly_schedules/)
})

test('employee cannot retrieve a published-status shift whose week is unpublished by ID', async (t) => {
    const queries = []
    t.mock.method(pool, 'execute', async (sql, params) => {
        const statement = sql.replace(/\s+/g, ' ').trim().toLowerCase()
        queries.push({ statement, params })
        if (statement.startsWith('select e.employee_id from employees e')) {
            return [[{ employee_id: 42 }]]
        }
        if (statement.startsWith('select shift_id')) {
            return [[]]
        }
        throw new Error(`Unexpected shift test SQL: ${statement}`)
    })
    const response = makeResponse()

    await getShiftById(
        {
            user: { user_id: 601, role: 'EMPLOYEE' },
            validated: { params: { id: 15 } },
        },
        response,
    )

    assert.equal(response.statusCode, 404)
    assert.match(queries[1].statement, /shift_status = 'published'/)
    assert.match(queries[1].statement, /exists \(\s*select 1\s*from weekly_schedules/)
    assert.deepEqual(queries[1].params, [15, 42])
})

test('publishing an empty week persists the publication marker transactionally', async (t) => {
    const statements = []
    let committed = false
    const connection = {
        async beginTransaction() {},
        async commit() {
            committed = true
        },
        async rollback() {
            assert.fail('Valid empty schedule publication must not roll back')
        },
        release() {},
        async execute(sql, params) {
            const statement = sql.replace(/\s+/g, ' ').trim().toLowerCase()
            statements.push({ statement, params })
            if (statement.startsWith('update shifts s')) {
                return [{ affectedRows: 0 }]
            }
            return [{ affectedRows: 1 }]
        },
    }
    t.mock.method(pool, 'getConnection', async () => connection)
    const response = makeResponse()

    await publishShifts(
        {
            user: { user_id: 602 },
            validated: {
                body: {
                    week_start: '2026-11-30',
                    week_end: '2026-12-06',
                },
            },
        },
        response,
    )

    assert.equal(response.statusCode, 200)
    assert.equal(committed, true)
    assert.deepEqual(response.body, {
        success: true,
        data: { published_count: 0 },
    })
    assert.ok(
        statements.some(({ statement }) =>
            statement.startsWith('insert ignore into weekly_schedules'),
        ),
    )
    assert.ok(
        statements.some(
            ({ statement, params }) =>
                statement.startsWith('update weekly_schedules') &&
                params[0] === 602 &&
                params[1] === '2026-11-30',
        ),
    )
})

test('manager can save a valid shift as a draft', async (t) => {
    let insertedShift = false
    let committed = false
    const connection = {
        async beginTransaction() {},
        async commit() {
            committed = true
        },
        async rollback() {
            assert.fail('Valid shift must not roll back')
        },
        release() {},
        async execute(sql, params) {
            const statement = sql.replace(/\s+/g, ' ').trim().toLowerCase()
            if (statement.startsWith('select e.employee_id, e.employment_status')) {
                return [[{
                    employee_id: 42,
                    employment_status: 'ACTIVE',
                    account_status: 'ACTIVE',
                    user_role: 'EMPLOYEE',
                }]]
            }
            if (statement.startsWith('select shift_id from shifts')) {
                return [[]]
            }
            if (statement.startsWith('insert into shifts')) {
                insertedShift = true
                assert.match(statement, /'draft'/)
                assert.deepEqual(params, [42, '2026-12-01', '09:00', '17:00'])
                return [{ insertId: 15 }]
            }
            if (statement.startsWith('select shift_id, employee_id')) {
                return [[{
                    shift_id: 15,
                    employee_id: 42,
                    work_date: '2026-12-01',
                    start_time: '09:00:00',
                    end_time: '17:00:00',
                    shift_status: 'DRAFT',
                }]]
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
                    employee_id: 42,
                    work_date: '2026-12-01',
                    start_time: '09:00',
                    end_time: '17:00',
                },
            },
        },
        response,
    )

    assert.equal(response.statusCode, 201)
    assert.equal(committed, true)
    assert.equal(insertedShift, true)
    assert.equal(response.body.data.shift_status, 'DRAFT')
})

test('manager can update a published shift immediately without changing its status', async (t) => {
    let updated = false
    let committed = false
    const connection = {
        async beginTransaction() {},
        async commit() {
            committed = true
        },
        async rollback() {
            assert.fail('Valid update must not roll back')
        },
        release() {},
        async execute(sql, params) {
            const statement = sql.replace(/\s+/g, ' ').trim().toLowerCase()
            if (statement.startsWith('select employee_id from shifts')) {
                return [[{ employee_id: 42 }]]
            }
            if (statement.startsWith('select e.employee_id, e.employment_status')) {
                return [[{
                    employee_id: 42,
                    employment_status: 'ACTIVE',
                    account_status: 'ACTIVE',
                    user_role: 'EMPLOYEE',
                }]]
            }
            if (statement.startsWith('select shift_id, employee_id') && statement.endsWith('for update')) {
                return [[{
                    shift_id: 15,
                    employee_id: 42,
                    work_date: '2026-12-01',
                    start_time: '09:00:00',
                    end_time: '17:00:00',
                    shift_status: 'PUBLISHED',
                }]]
            }
            if (statement.startsWith('select is_published from weekly_schedules')) {
                assert.deepEqual(params, ['2026-12-01', '2026-12-01'])
                return [[{ is_published: 1 }]]
            }
            if (statement.startsWith('select shift_id from shifts')) {
                return [[]]
            }
            if (statement.startsWith('update shifts set employee_id')) {
                updated = true
                assert.deepEqual(params, [42, '2026-12-01', '10:00', '18:00', 15])
                return [{ affectedRows: 1 }]
            }
            if (statement.startsWith('select shift_id, employee_id')) {
                return [[{
                    shift_id: 15,
                    employee_id: 42,
                    work_date: '2026-12-01',
                    start_time: '10:00:00',
                    end_time: '18:00:00',
                    shift_status: 'PUBLISHED',
                }]]
            }
            throw new Error(`Unexpected shift test SQL: ${statement}`)
        },
    }
    t.mock.method(pool, 'getConnection', async () => connection)
    const response = makeResponse()

    await updateShift(
        {
            validated: {
                params: { id: 15 },
                body: {
                    employee_id: 42,
                    work_date: '2026-12-01',
                    start_time: '10:00',
                    end_time: '18:00',
                },
            },
        },
        response,
    )

    assert.equal(response.statusCode, 200)
    assert.equal(committed, true)
    assert.equal(updated, true)
    assert.equal(response.body.data.shift_status, 'PUBLISHED')
})

test('manager cannot move a published shift into an unpublished week', async (t) => {
    let updated = false
    let rolledBack = false
    const connection = {
        async beginTransaction() {},
        async commit() {
            assert.fail('Move into unpublished week must not commit')
        },
        async rollback() {
            rolledBack = true
        },
        release() {},
        async execute(sql) {
            const statement = sql.replace(/\s+/g, ' ').trim().toLowerCase()
            if (statement.startsWith('select employee_id from shifts')) {
                return [[{ employee_id: 42 }]]
            }
            if (statement.startsWith('select e.employee_id, e.employment_status')) {
                return [[{
                    employee_id: 42,
                    employment_status: 'ACTIVE',
                    account_status: 'ACTIVE',
                    user_role: 'EMPLOYEE',
                }]]
            }
            if (statement.startsWith('select shift_id, employee_id') && statement.endsWith('for update')) {
                return [[{
                    shift_id: 15,
                    employee_id: 42,
                    work_date: '2026-12-01',
                    start_time: '09:00:00',
                    end_time: '17:00:00',
                    shift_status: 'PUBLISHED',
                }]]
            }
            if (statement.startsWith('select is_published from weekly_schedules')) {
                return [[]]
            }
            if (statement.startsWith('update shifts set employee_id')) {
                updated = true
            }
            throw new Error(`Unexpected shift test SQL: ${statement}`)
        },
    }
    t.mock.method(pool, 'getConnection', async () => connection)
    const response = makeResponse()

    await updateShift(
        {
            validated: {
                params: { id: 15 },
                body: {
                    employee_id: 42,
                    work_date: '2026-12-07',
                    start_time: '10:00',
                    end_time: '18:00',
                },
            },
        },
        response,
    )

    assert.equal(response.statusCode, 409)
    assert.equal(rolledBack, true)
    assert.equal(updated, false)
})

test('manager can move a draft shift into another unpublished week', async (t) => {
    let updated = false
    let checkedPublication = false
    const connection = {
        async beginTransaction() {},
        async commit() {},
        async rollback() {
            assert.fail('Moving a draft shift must not roll back')
        },
        release() {},
        async execute(sql) {
            const statement = sql.replace(/\s+/g, ' ').trim().toLowerCase()
            if (statement.startsWith('select employee_id from shifts')) {
                return [[{ employee_id: 42 }]]
            }
            if (statement.startsWith('select e.employee_id, e.employment_status')) {
                return [[{
                    employee_id: 42,
                    employment_status: 'ACTIVE',
                    account_status: 'ACTIVE',
                    user_role: 'EMPLOYEE',
                }]]
            }
            if (statement.startsWith('select shift_id, employee_id') && statement.endsWith('for update')) {
                return [[{
                    shift_id: 15,
                    employee_id: 42,
                    work_date: '2026-12-01',
                    start_time: '09:00:00',
                    end_time: '17:00:00',
                    shift_status: 'DRAFT',
                }]]
            }
            if (statement.startsWith('select is_published from weekly_schedules')) {
                checkedPublication = true
                return [[]]
            }
            if (statement.startsWith('select shift_id from shifts')) {
                return [[]]
            }
            if (statement.startsWith('update shifts set employee_id')) {
                updated = true
                return [{ affectedRows: 1 }]
            }
            if (statement.startsWith('select shift_id, employee_id')) {
                return [[{
                    shift_id: 15,
                    employee_id: 42,
                    work_date: '2026-12-07',
                    start_time: '10:00:00',
                    end_time: '18:00:00',
                    shift_status: 'DRAFT',
                }]]
            }
            throw new Error(`Unexpected shift test SQL: ${statement}`)
        },
    }
    t.mock.method(pool, 'getConnection', async () => connection)
    const response = makeResponse()

    await updateShift(
        {
            validated: {
                params: { id: 15 },
                body: {
                    employee_id: 42,
                    work_date: '2026-12-07',
                    start_time: '10:00',
                    end_time: '18:00',
                },
            },
        },
        response,
    )

    assert.equal(response.statusCode, 200)
    assert.equal(updated, true)
    assert.equal(checkedPublication, false)
    assert.equal(response.body.data.shift_status, 'DRAFT')
})

test('publishing a draft destination week makes its shifts visible to the employee', async (t) => {
    let destinationPublished = false
    let shiftPublished = false
    const connection = {
        async beginTransaction() {},
        async commit() {},
        async rollback() {
            assert.fail('Valid schedule publication must not roll back')
        },
        release() {},
        async execute(sql) {
            const statement = sql.replace(/\s+/g, ' ').trim().toLowerCase()
            if (statement.startsWith('update shifts s')) {
                shiftPublished = true
                return [{ affectedRows: 1 }]
            }
            if (statement.startsWith('update weekly_schedules')) {
                destinationPublished = true
                return [{ affectedRows: 1 }]
            }
            return [{ affectedRows: 1 }]
        },
    }
    t.mock.method(pool, 'getConnection', async () => connection)
    const publishResponse = makeResponse()

    await publishShifts(
        {
            user: { user_id: 702 },
            validated: {
                body: {
                    week_start: '2026-12-07',
                    week_end: '2026-12-13',
                },
            },
        },
        publishResponse,
    )

    assert.equal(publishResponse.statusCode, 200)
    assert.equal(shiftPublished, true)
    assert.equal(destinationPublished, true)

    t.mock.method(pool, 'execute', async (sql) => {
        const statement = sql.replace(/\s+/g, ' ').trim().toLowerCase()
        if (statement.startsWith('select e.employee_id from employees e')) {
            return [[{ employee_id: 42 }]]
        }
        if (statement.startsWith('select shift_id')) {
            assert.match(statement, /exists \(\s*select 1\s*from weekly_schedules/)
            return shiftPublished && destinationPublished
                ? [[{
                      shift_id: 15,
                      employee_id: 42,
                      work_date: '2026-12-07',
                      shift_status: 'PUBLISHED',
                  }]]
                : [[]]
        }
        if (statement.startsWith('select is_published')) {
            return [[{ is_published: destinationPublished ? 1 : 0 }]]
        }
        throw new Error(`Unexpected shift test SQL: ${statement}`)
    })
    const employeeResponse = makeResponse()

    await getShifts(
        {
            user: { user_id: 601, role: 'EMPLOYEE' },
            validated: {
                query: {
                    week_start: '2026-12-07',
                    week_end: '2026-12-13',
                },
            },
        },
        employeeResponse,
    )

    assert.equal(employeeResponse.statusCode, 200)
    assert.equal(employeeResponse.body.data.length, 1)
    assert.equal(employeeResponse.body.data[0].shift_status, 'PUBLISHED')
})

test('publishing a week moves saved draft shifts to published', async (t) => {
    let publishedShifts = false
    const connection = {
        async beginTransaction() {},
        async commit() {},
        async rollback() {
            assert.fail('Valid schedule publication must not roll back')
        },
        release() {},
        async execute(sql) {
            const statement = sql.replace(/\s+/g, ' ').trim().toLowerCase()
            if (statement.startsWith('update shifts s')) {
                publishedShifts = true
                return [{ affectedRows: 2 }]
            }
            return [{ affectedRows: 1 }]
        },
    }
    t.mock.method(pool, 'getConnection', async () => connection)
    const response = makeResponse()

    await publishShifts(
        {
            user: { user_id: 702 },
            validated: {
                body: {
                    week_start: '2026-11-30',
                    week_end: '2026-12-06',
                },
            },
        },
        response,
    )

    assert.equal(response.statusCode, 200)
    assert.equal(publishedShifts, true)
    assert.deepEqual(response.body.data, { published_count: 2 })
})

test('manager cannot create an overlapping non-cancelled shift', async (t) => {
    let insertedShift = false
    let rolledBack = false
    const connection = {
        async beginTransaction() {},
        async commit() {
            assert.fail('Overlapping shift must not commit')
        },
        async rollback() {
            rolledBack = true
        },
        release() {},
        async execute(sql) {
            const statement = sql.replace(/\s+/g, ' ').trim().toLowerCase()
            if (statement.startsWith('select e.employee_id, e.employment_status')) {
                return [[{
                    employee_id: 42,
                    employment_status: 'ACTIVE',
                    account_status: 'ACTIVE',
                    user_role: 'EMPLOYEE',
                }]]
            }
            if (statement.startsWith('select shift_id from shifts')) {
                return [[{ shift_id: 8 }]]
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
                    employee_id: 42,
                    work_date: '2026-12-01',
                    start_time: '10:00',
                    end_time: '15:00',
                },
            },
        },
        response,
    )

    assert.equal(response.statusCode, 409)
    assert.equal(rolledBack, true)
    assert.equal(insertedShift, false)
})
