import assert from 'node:assert/strict'
import test from 'node:test'
import pool from '../config/db.js'
import {
    approveOvertimeRequest,
    getApprovedOvertimeRecords,
    getMyOvertimeRequests,
    getOvertimeRequests,
    rejectOvertimeRequest,
    submitOvertimeRequest,
} from './overtimeRequestController.js'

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

const makeOvertimeRequest = (overrides = {}) => ({
    request_id: 51,
    employee_id: 12,
    request_type: 'OVERTIME',
    start_time: '2026-03-10 15:00:00',
    end_time: '2026-03-10 18:00:00',
    reason: 'Worked beyond the assigned shift',
    status: 'PENDING',
    confirmed_minutes: null,
    reviewed_by: null,
    reviewed_at: null,
    created_at: '2026-03-10 18:01:00',
    employee_name: 'Crane Tea Employee',
    reviewer_name: null,
    employee_user_id: 101,
    ...overrides,
})

const employeeRequest = (body = {}) => ({
    user: { user_id: 101, role: 'EMPLOYEE' },
    validated: { body, query: {}, params: {} },
})

const managerRequest = (requestId = 51, body = {}) => ({
    user: { user_id: 202, role: 'MANAGER' },
    validated: { params: { request_id: requestId }, body, query: {} },
})

const makeSubmissionConnection = ({
    employeeId = 12,
    overlaps = false,
    request = makeOvertimeRequest(),
} = {}) => {
    const state = {
        request,
        employeeId,
        overlaps,
        inserts: [],
        logs: [],
        statements: [],
        committed: false,
        rolledBack: false,
        released: false,
    }
    const connection = {
        async beginTransaction() {},
        async commit() {
            state.committed = true
        },
        async rollback() {
            state.rolledBack = true
        },
        release() {
            state.released = true
        },
        async execute(sql, params = []) {
            const statement = sql.replace(/\s+/g, ' ').trim().toLowerCase()
            state.statements.push({ statement, params })
            if (statement.startsWith('select e.employee_id from employees')) {
                return [employeeId == null ? [] : [{ employee_id: employeeId }]]
            }
            if (statement.startsWith('select shift_id from shifts where employee_id')) {
                return [overlaps ? [{ shift_id: 77 }] : []]
            }
            if (statement.startsWith('insert into requests')) {
                state.inserts.push({ statement, params })
                return [{ insertId: request.request_id }]
            }
            if (statement.startsWith('insert into activity_logs')) {
                state.logs.push({ statement, params })
                return [{ insertId: state.logs.length }]
            }
            if (statement.startsWith('select r.request_id')) {
                return [[{ ...request }]]
            }
            throw new Error(`Unexpected overtime submission SQL: ${statement}`)
        },
    }
    return { connection, state }
}

test('employee submission stores authenticated identity, UTC timestamps, and audit history', async (t) => {
    const { connection, state } = makeSubmissionConnection()
    t.mock.method(pool, 'getConnection', async () => connection)
    const response = makeResponse()

    await submitOvertimeRequest(
        employeeRequest({
            start_time: '2026-03-10T22:00',
            end_time: '2026-03-11T01:00',
            reason: 'Closing inventory',
            employee_id: 999,
        }),
        response,
    )

    assert.equal(response.statusCode, 201)
    assert.equal(response.body.data.request_type, 'OVERTIME')
    assert.equal(response.body.data.status, 'PENDING')
    assert.deepEqual(state.inserts[0].params, [
        12,
        '2026-03-10 15:00:00',
        '2026-03-10 18:00:00',
        'Closing inventory',
    ])
    assert.deepEqual(state.logs[0].params.slice(0, 4), [
        101,
        'OVERTIME_REQUEST_SUBMITTED',
        51,
        null,
    ])
    assert.match(state.inserts[0].statement, /utc_timestamp/)
    assert.equal(state.committed, true)
    assert.equal(state.released, true)
})

test('submission checks before-shift and cross-midnight intervals against every local date', async (t) => {
    for (const [start, end, expectedDays] of [
        ['2026-03-10T05:00', '2026-03-10T07:00', ['2026-03-10', '2026-03-10']],
        ['2026-03-10T22:00', '2026-03-11T01:00', ['2026-03-10', '2026-03-11']],
    ]) {
        const { connection, state } = makeSubmissionConnection()
        t.mock.method(pool, 'getConnection', async () => connection)
        const response = makeResponse()

        await submitOvertimeRequest(
            employeeRequest({
                start_time: start,
                end_time: end,
                reason: 'Outside the scheduled shift',
            }),
            response,
        )

        assert.equal(response.statusCode, 201)
        const overlapQuery = state.statements.find((entry) =>
            entry.statement.startsWith(
                'select shift_id from shifts where employee_id',
            ),
        )
        assert.deepEqual(overlapQuery.params.slice(1, 3), expectedDays)
        t.mock.restoreAll()
    }
})

test('submission rejects an interval overlapping any assigned shift and rolls back', async (t) => {
    const { connection, state } = makeSubmissionConnection({ overlaps: true })
    t.mock.method(pool, 'getConnection', async () => connection)
    const response = makeResponse()

    await submitOvertimeRequest(
        employeeRequest({
            start_time: '2026-03-10T16:30',
            end_time: '2026-03-10T18:00',
            reason: 'Overlapping shift',
        }),
        response,
    )

    assert.equal(response.statusCode, 409)
    assert.equal(state.inserts.length, 0)
    assert.equal(state.logs.length, 0)
    assert.equal(state.rolledBack, true)
})

test('submission rejects invalid intervals before database work', async (t) => {
    let connectionRequested = false
    t.mock.method(pool, 'getConnection', async () => {
        connectionRequested = true
        throw new Error('Should not connect')
    })
    const response = makeResponse()

    await submitOvertimeRequest(
        employeeRequest({
            start_time: '2026-03-10T22:00',
            end_time: '2026-03-10T22:00',
            reason: 'Zero duration',
        }),
        response,
    )

    assert.equal(response.statusCode, 400)
    assert.equal(connectionRequested, false)
})

const makeReviewHarness = ({
    request = makeOvertimeRequest(),
    failAudit = false,
    lock,
} = {}) => {
    const state = {
        request: { ...request },
        logs: [],
        committed: false,
        rollbackCount: 0,
    }
    const rowLock = lock ?? {
        held: false,
        waiters: [],
        async acquire() {
            if (!this.held) {
                this.held = true
                return
            }
            await new Promise((resolve) => this.waiters.push(resolve))
        },
        release() {
            const next = this.waiters.shift()
            if (next) next()
            else this.held = false
        },
    }
    let ownsLock = false
    let oldStatus = null
    const connection = {
        async beginTransaction() {},
        async execute(sql, params = []) {
            const statement = sql.replace(/\s+/g, ' ').trim().toLowerCase()
            if (statement.startsWith('select r.request_id, r.employee_id, r.start_time')) {
                await rowLock.acquire()
                ownsLock = true
                return [[{
                    ...state.request,
                    employee_user_id: request.employee_user_id,
                    employee_role: 'EMPLOYEE',
                }]]
            }
            if (statement.startsWith('update requests set status = ?')) {
                if (state.request.status !== 'PENDING') return [{ affectedRows: 0 }]
                oldStatus = state.request.status
                state.request.status = params[0]
                state.request.reviewed_by = params[1]
                state.request.confirmed_minutes = params[2]
                state.request.reviewed_at = '2026-03-10 18:05:00'
                return [{ affectedRows: 1 }]
            }
            if (statement.startsWith('insert into activity_logs')) {
                if (failAudit) throw new Error('audit insert failed')
                state.logs.push(params)
                return [{ insertId: state.logs.length }]
            }
            if (statement.startsWith('select r.request_id')) {
                return [[{ ...state.request }]]
            }
            throw new Error(`Unexpected overtime review SQL: ${statement}`)
        },
        async commit() {
            state.committed = true
            if (ownsLock) rowLock.release()
        },
        async rollback() {
            state.rollbackCount += 1
            if (oldStatus) state.request.status = oldStatus
            if (ownsLock) rowLock.release()
        },
        release() {
            if (ownsLock && !state.committed) rowLock.release()
        },
    }
    return { connection, state, rowLock }
}

test('manager can confirm full or reduced actual minutes and audit atomically', async (t) => {
    for (const confirmedMinutes of [180, 90]) {
        const { connection, state } = makeReviewHarness()
        t.mock.method(pool, 'getConnection', async () => connection)
        const response = makeResponse()

        await approveOvertimeRequest(
            managerRequest(51, { confirmed_minutes: confirmedMinutes }),
            response,
        )

        assert.equal(response.statusCode, 200)
        assert.equal(state.request.status, 'APPROVED')
        assert.equal(state.request.confirmed_minutes, confirmedMinutes)
        assert.equal(state.request.start_time, '2026-03-10 15:00:00')
        assert.equal(state.request.end_time, '2026-03-10 18:00:00')
        assert.equal(state.request.reviewed_by, 202)
        assert.equal(state.logs.length, 1)
        assert.equal(state.logs[0][1], 'OVERTIME_REQUEST_APPROVED')
        assert.equal(state.committed, true)
        t.mock.restoreAll()
    }
})

test('manager cannot confirm more than the submitted duration or zero minutes', async (t) => {
    for (const confirmedMinutes of [181, 0, -1]) {
        const { connection, state } = makeReviewHarness()
        t.mock.method(pool, 'getConnection', async () => connection)
        const response = makeResponse()

        await approveOvertimeRequest(
            managerRequest(51, { confirmed_minutes: confirmedMinutes }),
            response,
        )

        assert.equal(response.statusCode, 400)
        assert.equal(state.request.status, 'PENDING')
        assert.equal(state.logs.length, 0)
        assert.equal(state.rollbackCount, 1)
        t.mock.restoreAll()
    }
})

test('manager cannot review their own overtime request', async (t) => {
    const { connection, state } = makeReviewHarness({
        request: makeOvertimeRequest({ employee_user_id: 202 }),
    })
    t.mock.method(pool, 'getConnection', async () => connection)
    const response = makeResponse()

    await approveOvertimeRequest(
        managerRequest(51, { confirmed_minutes: 60 }),
        response,
    )

    assert.equal(response.statusCode, 403)
    assert.equal(state.request.status, 'PENDING')
    assert.equal(state.logs.length, 0)
})

test('rejection stores no confirmed minutes, and processed requests cannot be reviewed again', async (t) => {
    const { connection, state } = makeReviewHarness()
    t.mock.method(pool, 'getConnection', async () => connection)
    const response = makeResponse()

    await rejectOvertimeRequest(managerRequest(), response)

    assert.equal(response.statusCode, 200)
    assert.equal(state.request.status, 'REJECTED')
    assert.equal(state.request.confirmed_minutes, null)
    assert.equal(state.logs[0][1], 'OVERTIME_REQUEST_REJECTED')
    assert.equal(state.committed, true)

    t.mock.restoreAll()
    const processed = makeReviewHarness({
        request: makeOvertimeRequest({ status: 'APPROVED', confirmed_minutes: 90 }),
    })
    t.mock.method(pool, 'getConnection', async () => processed.connection)
    const secondResponse = makeResponse()
    await rejectOvertimeRequest(managerRequest(), secondResponse)
    assert.equal(secondResponse.statusCode, 409)
    assert.equal(processed.state.logs.length, 0)
})

test('concurrent manager reviews process one overtime request exactly once', async (t) => {
    const lock = {
        held: false,
        waiters: [],
        async acquire() {
            if (!this.held) {
                this.held = true
                return
            }
            await new Promise((resolve) => this.waiters.push(resolve))
        },
        release() {
            const next = this.waiters.shift()
            if (next) next()
            else this.held = false
        },
    }
    const first = makeReviewHarness({ lock })
    const second = makeReviewHarness({ lock, request: first.state.request })
    second.state.request = first.state.request
    let nextConnection = 0
    const connections = [first.connection, second.connection]
    t.mock.method(pool, 'getConnection', async () => connections[nextConnection++])
    const firstResponse = makeResponse()
    const secondResponse = makeResponse()

    await Promise.all([
        approveOvertimeRequest(
            managerRequest(51, { confirmed_minutes: 120 }),
            firstResponse,
        ),
        rejectOvertimeRequest(managerRequest(), secondResponse),
    ])

    assert.equal(
        [firstResponse.statusCode, secondResponse.statusCode].filter(
            (status) => status === 200,
        ).length,
        1,
    )
    assert.equal(first.state.logs.length + second.state.logs.length, 1)
})

test('employee history and manager lists stay type- and owner-scoped', async (t) => {
    const calls = []
    t.mock.method(pool, 'execute', async (sql, params = []) => {
        const statement = sql.replace(/\s+/g, ' ').trim().toLowerCase()
        calls.push({ statement, params })
        if (statement.startsWith('select e.employee_id from employees')) {
            return [[{ employee_id: 12 }]]
        }
        return [[makeOvertimeRequest()]]
    })
    const employeeResponse = makeResponse()
    await getMyOvertimeRequests({
        user: { user_id: 101, role: 'EMPLOYEE' },
        validated: { query: { status: 'PENDING', employee_id: 999 } },
    }, employeeResponse)
    assert.match(calls[1].statement, /r\.request_type = 'overtime'/)
    assert.match(calls[1].statement, /r\.employee_id = \?/)
    assert.deepEqual(calls[1].params, [12, 'PENDING'])
    assert.equal(employeeResponse.body.data[0].request_type, 'OVERTIME')

    calls.length = 0
    const managerResponse = makeResponse()
    await getOvertimeRequests({
        user: { user_id: 202, role: 'MANAGER' },
        validated: { query: { status: 'APPROVED' } },
    }, managerResponse)
    assert.match(calls[0].statement, /r\.request_type = 'overtime'/)
    assert.match(calls[0].statement, /employee_user\.role = 'employee'/)
    assert.match(calls[0].statement, /r\.status = \?/)
    assert.deepEqual(calls[0].params, ['APPROVED'])
})

test('payroll endpoint exposes only approved records with confirmed minutes', async (t) => {
    let query
    t.mock.method(pool, 'execute', async (sql, params = []) => {
        query = { statement: sql.replace(/\s+/g, ' ').trim().toLowerCase(), params }
        return [[{
            request_id: 51,
            employee_id: 12,
            request_type: 'OVERTIME',
            start_time: '2026-03-10 11:00:00',
            end_time: '2026-03-10 14:00:00',
            confirmed_minutes: 90,
            approval_status: 'APPROVED',
            approved_by: 202,
            approved_at: '2026-03-10 18:05:00',
        }]]
    })
    const response = makeResponse()

    await getApprovedOvertimeRecords({
        user: { user_id: 202, role: 'MANAGER' },
    }, response)

    assert.match(query.statement, /r\.status = 'approved'/)
    assert.match(query.statement, /r\.confirmed_minutes is not null/)
    assert.match(query.statement, /date_format\(r\.start_time/)
    assert.match(query.statement, /date_format\(r\.end_time/)
    assert.equal(response.body.data[0].confirmed_minutes, 90)
    assert.equal(response.body.data[0].start_time, '2026-03-10 11:00:00')
    assert.equal(response.body.data[0].end_time, '2026-03-10 14:00:00')
    assert.equal('actual_start_time' in response.body.data[0], false)
    assert.equal('actual_end_time' in response.body.data[0], false)
    assert.equal('actual_minutes' in response.body.data[0], false)
})
