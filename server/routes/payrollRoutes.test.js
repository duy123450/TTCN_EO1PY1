import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import express from 'express'
import jwt from 'jsonwebtoken'
import pool from '../config/db.js'
import payrollRoutes from './payrollRoutes.js'

const accessSecret = 'payroll-route-test-access-secret-0123456789'
const originalAccessSecret = process.env.JWT_ACCESS_SECRET
const originalRefreshSecret = process.env.JWT_REFRESH_SECRET
const originalAccessExpiry = process.env.JWT_ACCESS_EXPIRES_IN
const originalRefreshExpiry = process.env.JWT_REFRESH_EXPIRES_IN
const originalExecute = pool.execute
const originalGetConnection = pool.getConnection
const users = new Map()
const database = {
    payrolls: [],
    details: [],
    activityLogs: [],
    employeeAccounts: [],
    personalPayslipQuery: null,
    attendanceRecords: [{
        attendance_id: 12,
        employee_id: 42,
        check_in: '2026-03-01 01:00:00',
        check_out: '2026-03-01 02:00:00',
        working_minutes: 60,
        attendance_status: 'VALID',
        work_date: '2026-03-01',
        has_pending_correction: 0,
    }],
    attendanceQuery: null,
    attendanceQueryParams: null,
    failPayrollDetailInsert: false,
    failRollback: false,
    commits: 0,
    rollbacks: 0,
    releases: 0,
    destroyed: 0,
}
let server
let baseUrl

const createToken = (role, userId) =>
    jwt.sign(
        {
            user_id: userId,
            username: `test-${userId}`,
            role,
            token_type: 'access',
        },
        accessSecret,
        { expiresIn: '10m' },
    )

const isPeriod = (payroll) =>
    payroll.period_start === '2026-03-01' &&
    payroll.period_end === '2026-03-31'

const fakeConnection = () => {
    let destroyed = false
    return {
        async beginTransaction() {},
        async commit() {
            database.commits += 1
        },
        async rollback() {
            database.rollbacks += 1
            if (database.failRollback) {
                throw new Error('injected rollback failure')
            }
        },
        destroy() {
            destroyed = true
            database.destroyed += 1
        },
        release() {
            if (!destroyed) database.releases += 1
        },
        async execute(sql, params = []) {
            const query = sql.replace(/\s+/g, ' ').trim()
            if (query.includes('GET_LOCK')) return [[{ acquired: 1 }], []]
            if (query.includes('RELEASE_LOCK')) return [[{ released: 1 }], []]
            if (query.startsWith('SELECT payroll_id, payment_status FROM PAYROLLS')) {
                return [database.payrolls.filter(isPeriod), []]
            }
            if (query.includes('FROM EMPLOYEES e') && query.includes('u.role =')) {
                return [[{
                    employee_id: 42,
                    full_name: 'Nguyễn An',
                    employee_type: 'PART_TIME',
                    start_date: '2025-01-01',
                    employment_status: 'ACTIVE',
                    probation_status: 'PASSED',
                }], []]
            }
            if (query.includes('FROM SALARY_CONFIGS')) {
                return [[{
                    config_id: 3,
                    employee_type: 'PART_TIME',
                    hourly_rate: '23000.00',
                    probation_hourly_rate: '20000.00',
                    effective_from: '2026-01-01',
                    effective_to: null,
                }], []]
            }
            if (query.includes('FROM ATTENDANCE a')) {
                database.attendanceQuery = query
                database.attendanceQueryParams = params
                return [database.attendanceRecords, []]
            }
            if (query.includes('FROM REQUESTS r')) return [[], []]
            if (query.startsWith('INSERT INTO PAYROLLS')) {
                const payroll = {
                    payroll_id: 7,
                    employee_id: params[0],
                    period_start: params[1],
                    period_end: params[2],
                    total_working_minutes: params[3],
                    total_overtime_minutes: params[4],
                    gross_salary: params[5],
                    total_deductions: params[6],
                    net_salary: params[7],
                    employee_name_snapshot: params[8],
                    employee_type_snapshot: params[9],
                    calculation_snapshot: params[10],
                    review_warnings: params[11],
                    payment_status: 'DRAFT',
                    finalized_by: null,
                    finalized_at: null,
                }
                database.payrolls.push(payroll)
                return [{ insertId: payroll.payroll_id }, []]
            }
            if (query.startsWith('INSERT INTO PAYROLL_DETAILS')) {
                if (database.failPayrollDetailInsert) {
                    throw new Error('injected payroll detail insert failure')
                }
                database.details.push({
                    detail_id: database.details.length + 1,
                    payroll_id: params[0],
                    item_name: params[1],
                    item_type: params[2],
                    amount: params[3],
                    description: params[4],
                    source_type: params[5] ?? 'MANAGER_ADJUSTMENT',
                })
                return [{ affectedRows: 1 }, []]
            }
            if (query.startsWith('DELETE FROM PAYROLL_DETAILS')) {
                database.details = database.details.filter(
                    (detail) =>
                        detail.payroll_id !== Number(params[0]) ||
                        detail.source_type !== 'MANAGER_ADJUSTMENT',
                )
                return [{ affectedRows: 1 }, []]
            }
            if (query.startsWith('UPDATE PAYROLLS SET gross_salary')) {
                const payroll = database.payrolls.find(
                    (item) => item.payroll_id === Number(params[3]),
                )
                Object.assign(payroll, {
                    gross_salary: params[0],
                    total_deductions: params[1],
                    net_salary: params[2],
                })
                return [{ affectedRows: 1 }, []]
            }
            if (query.startsWith('UPDATE PAYROLLS SET payment_status')) {
                const payroll = database.payrolls.find(
                    (item) => item.payroll_id === Number(params[1]),
                )
                Object.assign(payroll, {
                    payment_status: 'FINALIZED',
                    finalized_by: params[0],
                    finalized_at: '2026-04-01 12:00:00',
                })
                return [{ affectedRows: 1 }, []]
            }
            if (query.startsWith('INSERT INTO ACTIVITY_LOGS')) {
                database.activityLogs.push({
                    log_id: database.activityLogs.length + 1,
                    user_id: params[0],
                    action: params[1],
                    entity_type: 'PAYROLL',
                    entity_id: params[2],
                    old_value: params[3],
                    new_value: params[4],
                    created_at: '2026-04-01 12:00:00',
                })
                return [{ affectedRows: 1 }, []]
            }
            if (query.startsWith('SELECT payroll_id, employee_id, period_start')) {
                return [
                    database.payrolls.filter(
                        (item) => item.payroll_id === Number(params[0]),
                    ),
                    [],
                ]
            }
            if (query.startsWith('SELECT payroll_id, employee_id, gross_salary')) {
                return [database.payrolls.filter(isPeriod), []]
            }
            if (query.startsWith('SELECT p.payroll_id')) {
                const rows = params.length === 1
                    ? database.payrolls.filter((item) => item.payroll_id === Number(params[0]))
                    : database.payrolls.filter(isPeriod)
                return [rows.map((item) => ({
                    ...item,
                    employee_name: item.employee_name_snapshot,
                    employee_type: item.employee_type_snapshot,
                })), []]
            }
            if (query.startsWith('SELECT detail_id, payroll_id')) {
                const ids = params.map(Number)
                return [
                    database.details.filter((detail) => ids.includes(detail.payroll_id)),
                    [],
                ]
            }
            if (query.startsWith('SELECT detail_id')) {
                return [
                    database.details.filter(
                        (detail) => detail.payroll_id === Number(params[0]),
                    ),
                    [],
                ]
            }
            throw new Error(`Unexpected SQL in payroll test: ${query}`)
        },
    }
}

before(async () => {
    process.env.JWT_ACCESS_SECRET = accessSecret
    process.env.JWT_REFRESH_SECRET = 'payroll-route-test-refresh-secret-0123456789'
    process.env.JWT_ACCESS_EXPIRES_IN = '15m'
    process.env.JWT_REFRESH_EXPIRES_IN = '7d'

    pool.execute = async (sql, params) => {
        if (/FROM users/i.test(sql)) {
            const user = users.get(Number(params[0]))
            return [[user].filter(Boolean), []]
        }
        if (/FROM ACTIVITY_LOGS l/i.test(sql)) {
            const actions = params.slice(1)
            return [
                database.activityLogs
                    .filter(
                        (item) =>
                            item.entity_type === 'PAYROLL' &&
                            item.entity_id === Number(params[0]) &&
                            actions.includes(item.action),
                    )
                    .map((item) => ({
                        ...item,
                        actor_user_id: item.user_id,
                        actor_username: users.get(item.user_id)?.username ?? null,
                    }))
                    .sort((left, right) => left.log_id - right.log_id),
                [],
            ]
        }
        if (/FROM PAYROLLS p/i.test(sql)) {
            if (sql.includes('p.payroll_id = ?')) {
                return [
                    database.payrolls
                        .filter((item) => item.payroll_id === Number(params[0]))
                        .map((item) => ({
                            payroll_id: item.payroll_id,
                            period_start: item.period_start,
                            period_end: item.period_end,
                        })),
                    [],
                ]
            }
            if (sql.includes('e.user_id = ?')) {
                database.personalPayslipQuery = { sql, params }
                const employee = database.employeeAccounts.find(
                    (account) => account.user_id === Number(params[0]),
                )
                const finalizedPayrolls = employee
                    ? database.payrolls.filter(
                        (payroll) =>
                            payroll.employee_id === employee.employee_id &&
                            ['FINALIZED', 'PAID'].includes(payroll.payment_status),
                    )
                    : []
                if (sql.includes('p.period_start = ?')) {
                    return [
                        finalizedPayrolls
                            .filter(
                                (payroll) =>
                                    payroll.period_start === params[1] &&
                                    payroll.period_end === params[2],
                            )
                            .map((payroll) => ({
                                ...payroll,
                                employee_name: payroll.employee_name_snapshot,
                                employee_type: payroll.employee_type_snapshot,
                            })),
                        [],
                    ]
                }
                return [
                    finalizedPayrolls.map((payroll) => ({
                        month: payroll.period_start.slice(0, 7),
                        period_start: payroll.period_start,
                        period_end: payroll.period_end,
                        payment_status: payroll.payment_status,
                        finalized_at: payroll.finalized_at,
                    })),
                    [],
                ]
            }
            return [database.payrolls.filter(isPeriod).map((item) => ({
                ...item,
                employee_name: item.employee_name_snapshot,
                employee_type: item.employee_type_snapshot,
            })), []]
        }
        if (/FROM PAYROLL_DETAILS/i.test(sql)) {
            const ids = params.map(Number)
            return [database.details.filter((detail) => ids.includes(detail.payroll_id)), []]
        }
        throw new Error(`Unexpected SQL in route test: ${sql}`)
    }
    pool.getConnection = async () => fakeConnection()

    const app = express()
    app.use(express.json())
    app.use('/api/payrolls', payrollRoutes)
    server = await new Promise((resolve) => {
        const listeningServer = app.listen(0, () => resolve(listeningServer))
    })
    baseUrl = `http://127.0.0.1:${server.address().port}`
})

after(async () => {
    await new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()))
    })
    pool.execute = originalExecute
    pool.getConnection = originalGetConnection
    if (originalAccessSecret === undefined) delete process.env.JWT_ACCESS_SECRET
    else process.env.JWT_ACCESS_SECRET = originalAccessSecret
    if (originalRefreshSecret === undefined) delete process.env.JWT_REFRESH_SECRET
    else process.env.JWT_REFRESH_SECRET = originalRefreshSecret
    if (originalAccessExpiry === undefined) delete process.env.JWT_ACCESS_EXPIRES_IN
    else process.env.JWT_ACCESS_EXPIRES_IN = originalAccessExpiry
    if (originalRefreshExpiry === undefined) delete process.env.JWT_REFRESH_EXPIRES_IN
    else process.env.JWT_REFRESH_EXPIRES_IN = originalRefreshExpiry
})

test('MANAGER can list payrolls for a completed calendar month', async () => {
    users.set(1, {
        user_id: 1,
        username: 'test-1',
        role: 'MANAGER',
        account_status: 'ACTIVE',
    })
    const response = await fetch(`${baseUrl}/api/payrolls?month=2026-03`, {
        headers: { authorization: `Bearer ${createToken('MANAGER', 1)}` },
    })

    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), { success: true, data: null })
})

test('EMPLOYEE and ADMIN cannot access payroll management endpoints', async () => {
    for (const [userId, role] of [[2, 'EMPLOYEE'], [3, 'ADMIN']]) {
        users.set(userId, {
            user_id: userId,
            username: `test-${userId}`,
            role,
            account_status: 'ACTIVE',
        })
        const response = await fetch(`${baseUrl}/api/payrolls?month=2026-03`, {
            headers: { authorization: `Bearer ${createToken(role, userId)}` },
        })
        assert.equal(response.status, 403)
        assert.equal((await response.json()).message, 'Insufficient permissions')
    }
})

test('payroll routes require authentication and validate month input', async () => {
    const unauthenticated = await fetch(`${baseUrl}/api/payrolls?month=2026-03`)
    assert.equal(unauthenticated.status, 401)

    const token = createToken('MANAGER', 1)
    const invalidMonth = await fetch(`${baseUrl}/api/payrolls/drafts`, {
        method: 'POST',
        headers: {
            authorization: `Bearer ${token}`,
            'content-type': 'application/json',
        },
        body: JSON.stringify({ month: 'not-a-month' }),
    })
    assert.equal(invalidMonth.status, 400)
})

test('MANAGER can retrieve adjustment and finalization history for one payroll', async () => {
    users.set(1, {
        user_id: 1,
        username: 'test-1',
        role: 'MANAGER',
        account_status: 'ACTIVE',
    })
    database.payrolls = [
        {
            payroll_id: 19,
            period_start: '2026-03-01',
            period_end: '2026-03-31',
        },
        {
            payroll_id: 20,
            period_start: '2026-03-01',
            period_end: '2026-03-31',
        },
    ]
    database.activityLogs = [
        {
            log_id: 20,
            user_id: 1,
            entity_type: 'PAYROLL',
            entity_id: 19,
            action: 'PAYROLL_ADJUSTMENTS_UPDATED',
            old_value: JSON.stringify({
                adjustments: [],
                gross_salary: 23000,
                total_deductions: 0,
                net_salary: 23000,
            }),
            new_value: JSON.stringify({
                adjustments: [{
                    item_name: 'Phụ cấp',
                    item_type: 'INCOME',
                    amount: 1000,
                    description: 'Đã duyệt',
                }],
                gross_salary: 24000,
                total_deductions: 0,
                net_salary: 24000,
            }),
            created_at: '2026-04-01 10:00:00',
        },
        {
            log_id: 21,
            user_id: 1,
            entity_type: 'PAYROLL',
            entity_id: 19,
            action: 'PAYROLL_FINALIZED',
            old_value: JSON.stringify({ payment_status: 'DRAFT' }),
            new_value: JSON.stringify({
                payment_status: 'FINALIZED',
                gross_salary: 24000,
                total_deductions: 0,
                net_salary: 24000,
            }),
            created_at: '2026-04-01 12:00:00',
        },
        {
            log_id: 22,
            user_id: 1,
            entity_type: 'PAYROLL',
            entity_id: 20,
            action: 'PAYROLL_FINALIZED',
            old_value: JSON.stringify({ payment_status: 'DRAFT' }),
            new_value: JSON.stringify({ payment_status: 'FINALIZED' }),
            created_at: '2026-04-01 13:00:00',
        },
        {
            log_id: 23,
            user_id: 1,
            entity_type: 'PAYROLL',
            entity_id: 19,
            action: 'PAYROLL_DRAFT_CREATED',
            old_value: null,
            new_value: JSON.stringify({ gross_salary: 23000 }),
            created_at: '2026-04-01 09:00:00',
        },
    ]

    const response = await fetch(`${baseUrl}/api/payrolls/19/history`, {
        headers: { authorization: `Bearer ${createToken('MANAGER', 1)}` },
    })
    const body = await response.json()

    assert.equal(response.status, 200)
    assert.equal(body.data.payroll_id, 19)
    assert.equal(body.data.period_start, '2026-03-01')
    assert.deepEqual(
        body.data.history.map((item) => item.action),
        ['PAYROLL_ADJUSTMENTS_UPDATED', 'PAYROLL_FINALIZED'],
    )
    assert.equal(body.data.history[0].actor.username, 'test-1')
    assert.equal(body.data.history[0].created_at, '2026-04-01 10:00:00')
    assert.equal(body.data.history[0].old_value.gross_salary, 23000)
    assert.equal(body.data.history[0].new_value.adjustments[0].description, 'Đã duyệt')
    assert.equal(body.data.history[1].new_value.payment_status, 'FINALIZED')
})

test('payroll history denies non-managers and unauthenticated callers', async () => {
    const unauthenticated = await fetch(`${baseUrl}/api/payrolls/19/history`)
    assert.equal(unauthenticated.status, 401)

    for (const [userId, role] of [[2, 'EMPLOYEE'], [3, 'ADMIN']]) {
        users.set(userId, {
            user_id: userId,
            username: `test-${userId}`,
            role,
            account_status: 'ACTIVE',
        })
        const response = await fetch(`${baseUrl}/api/payrolls/19/history`, {
            headers: { authorization: `Bearer ${createToken(role, userId)}` },
        })
        assert.equal(response.status, 403)
    }
})

test('payroll history distinguishes unknown payrolls from empty history', async () => {
    users.set(1, {
        user_id: 1,
        username: 'test-1',
        role: 'MANAGER',
        account_status: 'ACTIVE',
    })
    database.payrolls = [{
        payroll_id: 19,
        period_start: '2026-03-01',
        period_end: '2026-03-31',
    }]
    database.activityLogs = []
    const headers = { authorization: `Bearer ${createToken('MANAGER', 1)}` }

    const empty = await fetch(`${baseUrl}/api/payrolls/19/history`, { headers })
    assert.equal(empty.status, 200)
    assert.deepEqual((await empty.json()).data.history, [])

    const unknown = await fetch(`${baseUrl}/api/payrolls/999/history`, { headers })
    assert.equal(unknown.status, 404)
})

test('includes missing-check-in attendance in the selected payroll period', async () => {
    database.payrolls = []
    database.details = []
    database.attendanceRecords = [
        {
            attendance_id: 12,
            employee_id: 42,
            check_in: '2026-03-01 01:00:00',
            check_out: '2026-03-01 02:00:00',
            working_minutes: 60,
            attendance_status: 'VALID',
            work_date: '2026-03-01',
            has_pending_correction: 0,
        },
        {
            attendance_id: 13,
            employee_id: 42,
            check_in: null,
            check_out: null,
            working_minutes: null,
            attendance_status: 'INCOMPLETE',
            work_date: '2026-03-02',
            has_pending_correction: 0,
        },
    ]

    const response = await fetch(`${baseUrl}/api/payrolls/drafts`, {
        method: 'POST',
        headers: {
            authorization: `Bearer ${createToken('MANAGER', 1)}`,
            'content-type': 'application/json',
        },
        body: JSON.stringify({ month: '2026-03' }),
    })
    const body = await response.json()

    assert.equal(response.status, 201)
    assert.match(database.attendanceQuery, /a\.check_in IS NULL/)
    assert.match(database.attendanceQuery, /s\.work_date BETWEEN \? AND \?/)
    assert.deepEqual(database.attendanceQueryParams.slice(0, 2), [
        '2026-03-01',
        '2026-03-31',
    ])
    assert.equal(body.data.payrolls[0].regular_working_minutes, 60)
    assert.equal(body.data.payrolls[0].gross_salary, '23000.00')
    assert.ok(
        body.data.payrolls[0].review_warnings.some(
            (warning) =>
                warning.code === 'ATTENDANCE_INCOMPLETE' &&
                warning.attendance_id === 13,
        ),
    )
})

test('MANAGER can create a unique draft, adjust it, and finalize it transactionally', async () => {
    database.payrolls = []
    database.details = []
    database.attendanceRecords = [{
        attendance_id: 12,
        employee_id: 42,
        check_in: '2026-03-01 01:00:00',
        check_out: '2026-03-01 02:00:00',
        working_minutes: 60,
        attendance_status: 'VALID',
        work_date: '2026-03-01',
        has_pending_correction: 0,
    }]
    database.commits = 0
    database.rollbacks = 0
    const token = createToken('MANAGER', 1)
    const headers = {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
    }

    const create = () => fetch(`${baseUrl}/api/payrolls/drafts`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ month: '2026-03' }),
    })
    const createdResponse = await create()
    assert.equal(createdResponse.status, 201)
    const created = await createdResponse.json()
    assert.equal(created.data.payrolls[0].gross_salary, '23000.00')
    assert.equal(created.data.payrolls[0].details[0].source_type, 'CALCULATED')
    assert.equal((await create()).status, 409)

    const updateResponse = await fetch(
        `${baseUrl}/api/payrolls/7/adjustments`,
        {
            method: 'PUT',
            headers,
            body: JSON.stringify({
                adjustments: [{
                    item_name: 'Điều chỉnh đã xác nhận',
                    item_type: 'INCOME',
                    amount: 1000,
                    description: 'Đã được quản lý xác nhận.',
                }],
            }),
        },
    )
    assert.equal(updateResponse.status, 200)
    const updated = await updateResponse.json()
    assert.equal(updated.data.net_salary, 24000)
    assert.ok(updated.data.details.some(
        (detail) => detail.source_type === 'MANAGER_ADJUSTMENT',
    ))

    const finalize = (acknowledgeWarnings) => fetch(
        `${baseUrl}/api/payrolls/2026-03/finalize`,
        {
            method: 'POST',
            headers,
            body: JSON.stringify({ acknowledge_warnings: acknowledgeWarnings }),
        },
    )
    assert.equal((await finalize(false)).status, 409)
    assert.equal(database.payrolls[0].payment_status, 'DRAFT')
    const finalizedResponse = await finalize(true)
    assert.equal(finalizedResponse.status, 200)
    const finalized = await finalizedResponse.json()
    assert.equal(finalized.data.payment_status, 'FINALIZED')
    assert.equal(finalized.data.payrolls[0].net_salary, 24000)
    assert.equal(database.commits, 3)
    assert.equal(database.rollbacks, 2)

    const updateFinalized = await fetch(
        `${baseUrl}/api/payrolls/7/adjustments`,
        {
            method: 'PUT',
            headers,
            body: JSON.stringify({ adjustments: [] }),
        },
    )
    assert.equal(updateFinalized.status, 409)
})

test('releases after successful rollback and destroys the connection if rollback fails', async () => {
    database.payrolls = []
    database.details = []
    database.failPayrollDetailInsert = true
    database.failRollback = false
    const token = createToken('MANAGER', 1)
    const createDraft = () =>
        fetch(`${baseUrl}/api/payrolls/drafts`, {
            method: 'POST',
            headers: {
                authorization: `Bearer ${token}`,
                'content-type': 'application/json',
            },
            body: JSON.stringify({ month: '2026-03' }),
        })

    const releasesBeforeSuccess = database.releases
    const destroyedBeforeSuccess = database.destroyed
    const loggedErrors = []
    const originalConsoleError = console.error
    console.error = (...args) => loggedErrors.push(args.join(' '))
    let failedRollbackResponse
    try {
        const successfulRollbackResponse = await createDraft()
        assert.equal(successfulRollbackResponse.status, 500)
        assert.equal(database.releases, releasesBeforeSuccess + 1)
        assert.equal(database.destroyed, destroyedBeforeSuccess)

        database.payrolls = []
        database.details = []
        database.failRollback = true
        const releasesBeforeFailure = database.releases
        const destroyedBeforeFailure = database.destroyed
        failedRollbackResponse = await createDraft()
        assert.equal(failedRollbackResponse.status, 500)
        assert.equal(database.destroyed, destroyedBeforeFailure + 1)
        assert.equal(database.releases, releasesBeforeFailure)
    } finally {
        console.error = originalConsoleError
    }

    assert.ok(
        loggedErrors.some((message) =>
            message.includes('injected payroll detail insert failure'),
        ),
    )
    assert.ok(
        loggedErrors.some((message) =>
            message.includes('injected rollback failure'),
        ),
    )

    database.payrolls = []
    database.details = []
    database.failPayrollDetailInsert = false
    database.failRollback = false
})

const personalPayroll = ({
    payrollId,
    employeeId,
    month,
    paymentStatus = 'FINALIZED',
    employeeName,
}) => {
    const [year, monthNumber] = month.split('-').map(Number)
    const periodEnd = new Date(Date.UTC(year, monthNumber, 0))
        .toISOString()
        .slice(0, 10)
    return {
        payroll_id: payrollId,
        employee_id: employeeId,
        employee_name_snapshot: employeeName,
        employee_type_snapshot: 'PART_TIME',
        period_start: `${month}-01`,
        period_end: periodEnd,
        total_working_minutes: 1200,
        total_overtime_minutes: 60,
        gross_salary: '500000.00',
        total_deductions: '10000.00',
        net_salary: '490000.00',
        payment_status: paymentStatus,
        finalized_by: 1,
        finalized_at: '2026-04-01 10:30:00',
        calculation_snapshot: { internal: 'not for employee response' },
        review_warnings: [{ code: 'MANAGER_ONLY' }],
    }
}

const setEmployeeTestUsers = () => {
    users.set(4, {
        user_id: 4,
        username: 'test-4',
        role: 'EMPLOYEE',
        account_status: 'ACTIVE',
    })
    users.set(5, {
        user_id: 5,
        username: 'test-5',
        role: 'EMPLOYEE',
        account_status: 'ACTIVE',
    })
    database.employeeAccounts = [
        { user_id: 4, employee_id: 42 },
        { user_id: 5, employee_id: 43 },
    ]
}

test('employee retrieves only their own finalized payslip and available periods', async () => {
    setEmployeeTestUsers()
    database.payrolls = [
        personalPayroll({
            payrollId: 21,
            employeeId: 42,
            month: '2026-03',
            employeeName: 'Nguyễn An',
        }),
        personalPayroll({
            payrollId: 22,
            employeeId: 43,
            month: '2026-03',
            employeeName: 'Trần Bình',
        }),
        personalPayroll({
            payrollId: 25,
            employeeId: 42,
            month: '2026-02',
            paymentStatus: 'PAID',
            employeeName: 'Nguyễn An',
        }),
        personalPayroll({
            payrollId: 23,
            employeeId: 42,
            month: '2026-01',
            paymentStatus: 'DRAFT',
            employeeName: 'Nguyễn An',
        }),
    ]
    database.details = [
        {
            payroll_id: 21,
            item_name: 'Lương giờ thường',
            item_type: 'INCOME',
            amount: '500000.00',
            description: 'Lương theo giờ đã chốt.',
        },
        {
            payroll_id: 22,
            item_name: 'Thông tin nhân viên khác',
            item_type: 'INCOME',
            amount: '900000.00',
            description: 'Không được trả về.',
        },
    ]
    const token = createToken('EMPLOYEE', 4)
    const headers = { authorization: `Bearer ${token}` }

    const periodsResponse = await fetch(`${baseUrl}/api/payrolls/me`, { headers })
    assert.equal(periodsResponse.status, 200)
    const periodsBody = await periodsResponse.json()
    assert.deepEqual(
        periodsBody.data.periods.map((period) => period.month),
        ['2026-03', '2026-02'],
    )

    const payslipResponse = await fetch(
        `${baseUrl}/api/payrolls/me?month=2026-03`,
        { headers },
    )
    assert.equal(payslipResponse.status, 200)
    const body = await payslipResponse.json()
    assert.equal(body.data.payslip.employee_name, 'Nguyễn An')
    assert.equal(body.data.payslip.net_salary, 490000)
    assert.deepEqual(
        body.data.payslip.details.map((detail) => detail.item_name),
        ['Lương giờ thường'],
    )
    assert.equal('employee_id' in body.data.payslip, false)
    assert.equal('finalized_by' in body.data.payslip, false)
    assert.equal('calculation_snapshot' in body.data.payslip, false)
    assert.equal('review_warnings' in body.data.payslip, false)
    assert.equal(database.personalPayslipQuery.params[0], 4)
    assert.match(database.personalPayslipQuery.sql, /e\.user_id = \?/)

    const paidPayslipResponse = await fetch(
        `${baseUrl}/api/payrolls/me?month=2026-02`,
        { headers },
    )
    assert.equal(paidPayslipResponse.status, 200)
    assert.equal(
        (await paidPayslipResponse.json()).data.payslip.payment_status,
        'PAID',
    )
})

test('employee cannot choose another employee identity in payslip requests', async () => {
    setEmployeeTestUsers()
    users.set(4, {
        user_id: 4,
        username: 'test-4',
        role: 'EMPLOYEE',
        account_status: 'ACTIVE',
    })

    const response = await fetch(
        `${baseUrl}/api/payrolls/me?month=2026-03&employee_id=43`,
        { headers: { authorization: `Bearer ${createToken('EMPLOYEE', 4)}` } },
    )
    assert.equal(response.status, 400)
})

test('draft and missing payslips are not exposed to employees', async () => {
    setEmployeeTestUsers()
    users.set(4, {
        user_id: 4,
        username: 'test-4',
        role: 'EMPLOYEE',
        account_status: 'ACTIVE',
    })
    database.payrolls = [
        personalPayroll({
            payrollId: 24,
            employeeId: 42,
            month: '2026-03',
            paymentStatus: 'DRAFT',
            employeeName: 'Nguyễn An',
        }),
    ]
    database.details = []
    const headers = { authorization: `Bearer ${createToken('EMPLOYEE', 4)}` }

    const periodsResponse = await fetch(`${baseUrl}/api/payrolls/me`, { headers })
    assert.equal(periodsResponse.status, 200)
    assert.deepEqual((await periodsResponse.json()).data.periods, [])

    const draftResponse = await fetch(
        `${baseUrl}/api/payrolls/me?month=2026-03`,
        { headers },
    )
    assert.equal(draftResponse.status, 404)
    assert.equal(
        (await draftResponse.json()).message,
        'Không tìm thấy phiếu lương đã chốt cho kỳ này.',
    )
})

test('personal payslips require authentication, employee role, and a valid period', async () => {
    setEmployeeTestUsers()
    users.set(6, {
        user_id: 6,
        username: 'test-6',
        role: 'MANAGER',
        account_status: 'ACTIVE',
    })
    users.set(7, {
        user_id: 7,
        username: 'test-7',
        role: 'ADMIN',
        account_status: 'ACTIVE',
    })
    assert.equal((await fetch(`${baseUrl}/api/payrolls/me`)).status, 401)

    for (const [userId, role] of [[6, 'MANAGER'], [7, 'ADMIN']]) {
        const response = await fetch(`${baseUrl}/api/payrolls/me`, {
            headers: { authorization: `Bearer ${createToken(role, userId)}` },
        })
        assert.equal(response.status, 403)
    }

    const invalidPeriod = await fetch(
        `${baseUrl}/api/payrolls/me?month=not-a-month`,
        { headers: { authorization: `Bearer ${createToken('EMPLOYEE', 4)}` } },
    )
    assert.equal(invalidPeriod.status, 400)

    const currentParts = Object.fromEntries(
        new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Asia/Ho_Chi_Minh',
            year: 'numeric',
            month: '2-digit',
        }).formatToParts(new Date()).map((part) => [part.type, part.value]),
    )
    const nextMonthDate = new Date(
        Date.UTC(Number(currentParts.year), Number(currentParts.month), 1),
    )
    const futureMonth = `${nextMonthDate.getUTCFullYear()}-${String(
        nextMonthDate.getUTCMonth() + 1,
    ).padStart(2, '0')}`
    const unendedPeriod = await fetch(
        `${baseUrl}/api/payrolls/me?month=${futureMonth}`,
        { headers: { authorization: `Bearer ${createToken('EMPLOYEE', 4)}` } },
    )
    assert.equal(unendedPeriod.status, 400)
})
