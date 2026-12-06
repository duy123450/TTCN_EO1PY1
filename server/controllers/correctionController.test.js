import assert from 'node:assert/strict'
import test from 'node:test'
import pool from '../config/db.js'
import {
    submitCorrection,
    approveCorrection,
    rejectCorrection,
} from './attendanceController.js'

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

const makeSubmissionConnection = ({
    employeeId = 12,
    attendanceOwnerId = 12,
    pending = false,
    failInsert = false,
} = {}) => {
    const state = {
        employeeId,
        attendanceOwnerId,
        pending,
        lockHeld: false,
        inserted: false,
        committed: false,
        rolledBack: false,
        statements: [],
    }
    const connection = {
        async beginTransaction() {},
        async commit() { state.committed = true },
        async rollback() { state.rolledBack = true },
        release() {},
        async execute(sql, params = []) {
            const statement = sql.replace(/\s+/g, ' ').trim().toLowerCase()
            state.statements.push({ statement, params })
            if (statement.startsWith('select e.employee_id from users')) {
                return [[{ employee_id: employeeId }]]
            }
            if (statement.startsWith('select attendance_id, employee_id, check_in, check_out')) {
                return attendanceOwnerId === employeeId
                    ? [[{
                        attendance_id: 31,
                        employee_id: employeeId,
                        check_in: '2026-11-20 08:00:00',
                        check_out: '2026-11-20 16:00:00',
                    }]]
                    : [[]]
            }
            if (statement.startsWith('select request_id')) {
                if (state.pending || state.lockHeld) {
                    return [state.pending
                        ? [{ request_id: 100 }]
                        : []]
                }
                state.lockHeld = true
                state.pending = true
                return [[]]
            }
            if (statement.startsWith('insert into requests')) {
                if (failInsert) throw new Error('request insert failed')
                state.inserted = true
                state.pending = true
                return [{ insertId: 100 }]
            }
            throw new Error(`Unexpected submission SQL: ${statement}`)
        },
    }
    return { connection, state }
}

const submissionRequest = (overrides = {}) => ({
    user: { user_id: 101, role: 'EMPLOYEE' },
    validated: {
        body: {
            attendance_id: 31,
            check_in: '2026-11-20T01:30:00Z',
            reason: 'Incorrect check-in',
        },
    },
    ...overrides,
})

test('employee can submit a correction for own attendance', async (t) => {
    const { connection, state } = makeSubmissionConnection()
    t.mock.method(pool, 'getConnection', async () => connection)
    t.mock.method(pool, 'execute', async () => [[{ request_id: 100 }]])
    const response = makeResponse()
    await submitCorrection(submissionRequest(), response)
    assert.equal(response.statusCode, 201)
    assert.equal(state.inserted, true)
    assert.equal(state.committed, true)
})

test('employee cannot correct attendance owned by another employee', async (t) => {
    const { connection, state } = makeSubmissionConnection({
        employeeId: 12,
        attendanceOwnerId: 99,
    })
    t.mock.method(pool, 'getConnection', async () => connection)
    const response = makeResponse()
    await submitCorrection(submissionRequest(), response)
    assert.equal(response.statusCode, 404)
    assert.equal(state.inserted, false)
    assert.equal(state.rolledBack, true)
})

test('submission rejects missing and invalid proposed timestamps', async (t) => {
    const missing = makeSubmissionConnection()
    t.mock.method(pool, 'getConnection', async () => missing.connection)
    const missingResponse = makeResponse()
    await submitCorrection({
        user: { user_id: 101, role: 'EMPLOYEE' },
        validated: { body: { attendance_id: 31, reason: 'Missing time' } },
    }, missingResponse)
    assert.equal(missingResponse.statusCode, 400)

    const invalid = makeSubmissionConnection()
    t.mock.restoreAll()
    t.mock.method(pool, 'getConnection', async () => invalid.connection)
    const invalidResponse = makeResponse()
    await submitCorrection(submissionRequest({
        validated: {
            body: {
                attendance_id: 31,
                check_in: 'not-a-timestamp',
                reason: 'Invalid time',
            },
        },
    }), invalidResponse)
    assert.equal(invalidResponse.statusCode, 400)
})

test('second pending request is rejected and resolved request allows another submission', async (t) => {
    const pending = makeSubmissionConnection({ pending: true })
    t.mock.method(pool, 'getConnection', async () => pending.connection)
    const pendingResponse = makeResponse()
    await submitCorrection(submissionRequest(), pendingResponse)
    assert.equal(pendingResponse.statusCode, 409)
    assert.equal(pending.state.inserted, false)

    const resolved = makeSubmissionConnection({ pending: false })
    t.mock.restoreAll()
    t.mock.method(pool, 'getConnection', async () => resolved.connection)
    t.mock.method(pool, 'execute', async () => [[{ request_id: 101 }]])
    const resolvedResponse = makeResponse()
    await submitCorrection(submissionRequest(), resolvedResponse)
    assert.equal(resolvedResponse.statusCode, 201)
    assert.equal(resolved.state.inserted, true)
})

const makeReviewConnection = ({
    employeeId = 12,
    reviewerEmployeeId = 20,
    status = 'PENDING',
    proposedCheckIn = '2026-11-20 07:30:00',
    proposedCheckOut = null,
    failAttendanceUpdate = false,
    failAuditInsert = false,
} = {}) => {
    const state = {
        status,
        lockHeld: false,
        attendanceUpdated: false,
        requestUpdated: false,
        auditInserted: false,
        committed: false,
        rolledBack: false,
        statements: [],
    }
    const attendance = {
        attendance_id: 31,
        employee_id: employeeId,
        check_in: '2026-11-20 08:00:00',
        check_out: '2026-11-20 16:00:00',
        working_minutes: 480,
        attendance_status: 'VALID',
        note: null,
        shift_id: 5,
    }
    const connection = {
        async beginTransaction() {},
        async commit() { state.committed = true },
        async rollback() { state.rolledBack = true },
        release() {},
        async execute(sql, params = []) {
            const statement = sql.replace(/\s+/g, ' ').trim().toLowerCase()
            state.statements.push({ statement, params })
            if (statement.startsWith('select request_id, employee_id')) {
                if (state.lockHeld && state.status === 'PENDING') {
                    return [[{
                        request_id: 100,
                        employee_id: employeeId,
                        attendance_id: 31,
                        proposed_check_in: proposedCheckIn,
                        proposed_check_out: proposedCheckOut,
                        reason: 'Incorrect clock-in',
                        status: 'APPROVED',
                        reviewed_by: null,
                    }]]
                }
                state.lockHeld = state.status === 'PENDING'
                return [[{
                    request_id: 100,
                    employee_id: employeeId,
                    attendance_id: 31,
                    proposed_check_in: proposedCheckIn,
                    proposed_check_out: proposedCheckOut,
                    reason: 'Incorrect clock-in',
                    status: state.status,
                    reviewed_by: null,
                }]]
            }
            if (statement.startsWith('select e.employee_id from users')) {
                return [[{ employee_id: reviewerEmployeeId }]]
            }
            if (statement.startsWith('select attendance_id, employee_id, check_in')) {
                return [[{ ...attendance }]]
            }
            if (statement.startsWith('select attendance_id, check_in')) {
                return [[{ ...attendance }]]
            }
            if (statement.startsWith('update attendance')) {
                if (failAttendanceUpdate) throw new Error('attendance update failed')
                state.attendanceUpdated = true
                return [{ affectedRows: 1 }]
            }
            if (statement.startsWith('update requests')) {
                if (state.status !== 'PENDING') return [{ affectedRows: 0 }]
                state.requestUpdated = true
                state.status = statement.includes("status = 'approved'")
                    ? 'APPROVED'
                    : 'REJECTED'
                return [{ affectedRows: 1 }]
            }
            if (statement.startsWith('insert into activity_logs')) {
                if (failAuditInsert) throw new Error('audit insertion failed')
                state.auditInserted = true
                return [{ insertId: 1 }]
            }
            throw new Error(`Unexpected review SQL: ${statement}`)
        },
    }
    return { connection, state }
}

const reviewRequest = (correctionId = 100) => ({
    user: { user_id: 201, role: 'MANAGER' },
    validated: { params: { correction_id: correctionId } },
})

test('approval updates unchanged timestamps, working minutes, request, and audit atomically', async (t) => {
    const { connection, state } = makeReviewConnection({
        proposedCheckIn: '2026-11-20 07:30:00',
        proposedCheckOut: null,
    })
    t.mock.method(pool, 'getConnection', async () => connection)
    const response = makeResponse()
    await approveCorrection(reviewRequest(), response)
    assert.equal(response.statusCode, 200)
    assert.equal(state.attendanceUpdated, true)
    assert.equal(state.requestUpdated, true)
    assert.equal(state.auditInserted, true)
    assert.equal(state.committed, true)
    assert.equal(state.status, 'APPROVED')
    const attendanceUpdate = state.statements.find((entry) =>
        entry.statement.startsWith('update attendance'),
    )
    assert.deepEqual(attendanceUpdate.params.slice(0, 3), [
        '2026-11-20 07:30:00',
        '2026-11-20 16:00:00',
        510,
    ])
})

test('manager cannot approve their own request', async (t) => {
    const { connection, state } = makeReviewConnection({
        employeeId: 12,
        reviewerEmployeeId: 12,
    })
    t.mock.method(pool, 'getConnection', async () => connection)
    const response = makeResponse()
    await approveCorrection(reviewRequest(), response)
    assert.equal(response.statusCode, 403)
    assert.equal(state.attendanceUpdated, false)
    assert.equal(state.rolledBack, true)
})

test('already-reviewed request cannot be approved again', async (t) => {
    const { connection, state } = makeReviewConnection({ status: 'APPROVED' })
    t.mock.method(pool, 'getConnection', async () => connection)
    const response = makeResponse()
    await approveCorrection(reviewRequest(), response)
    assert.equal(response.statusCode, 409)
    assert.equal(state.attendanceUpdated, false)
})

test('rejection leaves attendance unchanged and persists reviewer, reason, and audit', async (t) => {
    const { connection, state } = makeReviewConnection()
    t.mock.method(pool, 'getConnection', async () => connection)
    const response = makeResponse()
    await rejectCorrection({
        ...reviewRequest(),
        validated: {
            ...reviewRequest().validated,
            body: { reason: 'Incorrect evidence' },
        },
    }, response)
    assert.equal(response.statusCode, 200)
    assert.equal(state.attendanceUpdated, false)
    assert.equal(state.requestUpdated, true)
    assert.equal(state.auditInserted, true)
    assert.equal(state.committed, true)
    assert.equal(state.status, 'REJECTED')
})

test('manager cannot reject own request and already-rejected request cannot be reviewed again', async (t) => {
    const own = makeReviewConnection({ reviewerEmployeeId: 12 })
    t.mock.method(pool, 'getConnection', async () => own.connection)
    const ownResponse = makeResponse()
    await rejectCorrection({
        ...reviewRequest(),
        validated: { params: { correction_id: 100 }, body: { reason: 'Self' } },
    }, ownResponse)
    assert.equal(ownResponse.statusCode, 403)

    t.mock.restoreAll()
    const reviewed = makeReviewConnection({ status: 'REJECTED' })
    t.mock.method(pool, 'getConnection', async () => reviewed.connection)
    const reviewedResponse = makeResponse()
    await rejectCorrection({
        ...reviewRequest(),
        validated: { params: { correction_id: 100 }, body: { reason: 'Again' } },
    }, reviewedResponse)
    assert.equal(reviewedResponse.statusCode, 409)
})

test('approval rolls back when attendance update or audit insertion fails', async (t) => {
    for (const failure of ['attendance', 'audit']) {
        t.mock.restoreAll()
        const harness = makeReviewConnection(
            failure === 'attendance'
                ? { failAttendanceUpdate: true }
                : { failAuditInsert: true },
        )
        t.mock.method(pool, 'getConnection', async () => harness.connection)
        const response = makeResponse()
        await approveCorrection(reviewRequest(), response)
        assert.equal(response.statusCode, 500)
        assert.equal(harness.state.rolledBack, true)
        assert.equal(harness.state.committed, false)
    }
})

test('concurrent review and submission calls cannot apply or create duplicates twice', async (t) => {
    t.mock.restoreAll()
    const reviewHarness = makeReviewConnection()
    t.mock.method(pool, 'getConnection', async () => reviewHarness.connection)
    const first = makeResponse()
    const second = makeResponse()
    await Promise.all([
        approveCorrection(reviewRequest(), first),
        approveCorrection(reviewRequest(), second),
    ])
    assert.deepEqual(
        [first.statusCode, second.statusCode].sort(),
        [200, 409],
    )

    t.mock.restoreAll()
    const submissionHarness = makeSubmissionConnection()
    t.mock.method(pool, 'getConnection', async () => submissionHarness.connection)
    t.mock.method(pool, 'execute', async () => [[{ request_id: 100 }]])
    const submitOne = makeResponse()
    const submitTwo = makeResponse()
    await Promise.all([
        submitCorrection(submissionRequest(), submitOne),
        submitCorrection(submissionRequest(), submitTwo),
    ])
    assert.equal(submissionHarness.state.inserted, true)
    assert.ok(
        submitOne.statusCode === 201 || submitTwo.statusCode === 201,
    )
    assert.ok(
        submitOne.statusCode === 409 || submitTwo.statusCode === 409,
    )
})
