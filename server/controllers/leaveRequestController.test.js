import assert from 'node:assert/strict'
import test from 'node:test'
import pool from '../config/db.js'
import {
    approveLeaveRequest,
    getLeaveRequests,
    getMyLeaveRequests,
    rejectLeaveRequest,
    submitLeaveRequest,
} from './leaveRequestController.js'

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

const employeeRequest = (overrides = {}) => ({
    user: { user_id: 101, role: 'EMPLOYEE' },
    validated: {
        body: {
            start_date: '2026-11-20',
            end_date: '2026-11-22',
            reason: 'Personal leave',
        },
        query: {},
        params: {},
    },
    ...overrides,
})

const managerRequest = (requestId = 51) => ({
    user: { user_id: 202, role: 'MANAGER' },
    validated: { params: { request_id: requestId }, query: {}, body: {} },
})

test('employee submission persists a full-day pending leave using authenticated identity', async (t) => {
    let insert
    t.mock.method(pool, 'execute', async (sql, params = []) => {
        const statement = sql.replace(/\s+/g, ' ').trim().toLowerCase()
        if (statement.startsWith('select employee_id from employees')) {
            assert.deepEqual(params, [101])
            return [[{ employee_id: 12 }]]
        }
        if (statement.startsWith('insert into requests')) {
            insert = { statement, params }
            return [{ insertId: 51 }]
        }
        throw new Error(`Unexpected leave submission SQL: ${statement}`)
    })
    const response = makeResponse()

    await submitLeaveRequest(
        employeeRequest({
            validated: {
                body: {
                    start_date: '2026-11-20',
                    end_date: '2026-11-22',
                    reason: 'Personal leave',
                    employee_id: 999,
                },
                query: {},
                params: {},
            },
        }),
        response,
    )

    assert.equal(response.statusCode, 201)
    assert.equal(response.body.data.request_id, 51)
    assert.equal(response.body.data.status, 'PENDING')
    assert.equal(insert.params[0], 12)
    assert.deepEqual(insert.params.slice(1), [
        '2026-11-20 00:00:00',
        '2026-11-22 23:59:59',
        'Personal leave',
    ])
    assert.match(insert.statement, /'leave'.*'pending'/)
    assert.match(insert.statement, /utc_timestamp/)
})

test('employee history is scoped to the authenticated employee and ignores supplied IDs', async (t) => {
    const statements = []
    t.mock.method(pool, 'execute', async (sql, params = []) => {
        const statement = sql.replace(/\s+/g, ' ').trim().toLowerCase()
        statements.push({ statement, params })
        if (statement.startsWith('select employee_id from employees')) {
            return [[{ employee_id: 12 }]]
        }
        return [[{ request_id: 51, employee_id: 12, request_type: 'LEAVE' }]]
    })
    const response = makeResponse()

    await getMyLeaveRequests(employeeRequest({
        validated: {
            body: {},
            query: { employee_id: 999, status: 'APPROVED' },
            params: {},
        },
    }), response)

    assert.equal(response.statusCode, 200)
    assert.equal(statements.length, 2)
    assert.match(statements[1].statement, /r\.employee_id = \?/)
    assert.match(statements[1].statement, /r\.request_type = 'leave'/)
    assert.match(statements[1].statement, /r\.status = \?/)
    assert.deepEqual(statements[1].params, [12, 'APPROVED'])
    assert.equal(statements[1].params.includes(999), false)
})

test('manager history is limited to employee accounts and supports status filtering', async (t) => {
    let listing
    t.mock.method(pool, 'execute', async (sql, params = []) => {
        listing = {
            statement: sql.replace(/\s+/g, ' ').trim().toLowerCase(),
            params,
        }
        return [[{ request_id: 51, employee_id: 12, request_type: 'LEAVE' }]]
    })
    const response = makeResponse()

    await getLeaveRequests({
        user: { user_id: 202, role: 'MANAGER' },
        validated: { query: { status: 'PENDING' } },
    }, response)

    assert.equal(response.statusCode, 200)
    assert.match(listing.statement, /employee_user\.role = 'employee'/)
    assert.match(listing.statement, /r\.request_type = 'leave'/)
    assert.match(listing.statement, /r\.status = \?/)
    assert.deepEqual(listing.params, ['PENDING'])
})

const makeReviewHarness = ({
    status = 'PENDING',
    failAudit = false,
    sharedState = null,
    lock = null,
} = {}) => {
    const state = sharedState ?? {
        status,
        reviewedBy: null,
        auditEntries: [],
        auditStatements: [],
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
    let previousState = null
    const connection = {
        async beginTransaction() {},
        async execute(sql, params = []) {
            const statement = sql.replace(/\s+/g, ' ').trim().toLowerCase()
            if (statement.startsWith('select r.request_id')) {
                await rowLock.acquire()
                ownsLock = true
                return [[{
                    request_id: 51,
                    employee_id: 12,
                    start_time: '2026-11-20 00:00:00',
                    end_time: '2026-11-20 23:59:59',
                    reason: 'Personal leave',
                    status: state.status,
                }]]
            }
            if (statement.startsWith('update requests set status = ?')) {
                if (state.status !== 'PENDING') return [{ affectedRows: 0 }]
                previousState = {
                    status: state.status,
                    reviewedBy: state.reviewedBy,
                }
                state.status = params[0]
                state.reviewedBy = params[1]
                return [{ affectedRows: 1 }]
            }
            if (statement.startsWith('insert into activity_logs')) {
                if (failAudit) throw new Error('audit insert failed')
                state.auditEntries.push(params)
                state.auditStatements.push(statement)
                return [{ insertId: state.auditEntries.length }]
            }
            throw new Error(`Unexpected leave review SQL: ${statement}`)
        },
        async commit() {
            state.committed = true
            if (ownsLock) rowLock.release()
        },
        async rollback() {
            state.rollbackCount += 1
            if (previousState) {
                state.status = previousState.status
                state.reviewedBy = previousState.reviewedBy
            }
            if (ownsLock) rowLock.release()
        },
        release() {
            if (ownsLock && !state.committed) rowLock.release()
        },
    }
    return { connection, state }
}

test('manager approval persists status, reviewer, timestamp, and activity log in one transaction', async (t) => {
    const { connection, state } = makeReviewHarness()
    t.mock.method(pool, 'getConnection', async () => connection)
    const response = makeResponse()

    await approveLeaveRequest(managerRequest(), response)

    assert.equal(response.statusCode, 200)
    assert.equal(state.status, 'APPROVED')
    assert.equal(state.reviewedBy, 202)
    assert.equal(state.auditEntries.length, 1)
    assert.match(state.auditStatements[0], /utc_timestamp/)
    assert.match(state.auditEntries[0][1], /leave_request_approved/i)
    assert.equal(state.auditEntries[0][0], 202)
    assert.equal(state.committed, true)
})

test('manager rejection persists rejected status and activity log', async (t) => {
    const { connection, state } = makeReviewHarness()
    t.mock.method(pool, 'getConnection', async () => connection)
    const response = makeResponse()

    await rejectLeaveRequest(managerRequest(), response)

    assert.equal(response.statusCode, 200)
    assert.equal(state.status, 'REJECTED')
    assert.equal(state.reviewedBy, 202)
    assert.equal(state.auditEntries.length, 1)
    assert.match(state.auditEntries[0][1], /leave_request_rejected/i)
    assert.equal(state.committed, true)
})

test('already processed leave requests cannot be reviewed again', async (t) => {
    const { connection, state } = makeReviewHarness({ status: 'APPROVED' })
    t.mock.method(pool, 'getConnection', async () => connection)
    const response = makeResponse()

    await rejectLeaveRequest(managerRequest(), response)

    assert.equal(response.statusCode, 409)
    assert.equal(state.auditEntries.length, 0)
    assert.equal(state.committed, false)
    assert.equal(state.rollbackCount, 1)
})

test('review rolls back the status update if activity logging fails', async (t) => {
    const { connection, state } = makeReviewHarness({ failAudit: true })
    t.mock.method(pool, 'getConnection', async () => connection)
    const response = makeResponse()

    await approveLeaveRequest(managerRequest(), response)

    assert.equal(response.statusCode, 500)
    assert.equal(state.status, 'PENDING')
    assert.equal(state.auditEntries.length, 0)
    assert.equal(state.committed, false)
    assert.equal(state.rollbackCount, 1)
})

test('concurrent approve and reject attempts cannot process one request twice', async (t) => {
    const state = {
        status: 'PENDING',
        reviewedBy: null,
        auditEntries: [],
        auditStatements: [],
        committed: false,
        rollbackCount: 0,
    }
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
    t.mock.method(pool, 'getConnection', async () =>
        makeReviewHarness({ sharedState: state, lock }).connection,
    )
    const approveResponse = makeResponse()
    const rejectResponse = makeResponse()

    await Promise.all([
        approveLeaveRequest(managerRequest(), approveResponse),
        rejectLeaveRequest(managerRequest(), rejectResponse),
    ])

    assert.deepEqual(
        [approveResponse.statusCode, rejectResponse.statusCode].sort(),
        [200, 409],
    )
    assert.ok(['APPROVED', 'REJECTED'].includes(state.status))
    assert.equal(state.auditEntries.length, 1)
})
