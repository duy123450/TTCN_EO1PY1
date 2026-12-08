import assert from 'node:assert/strict'
import test from 'node:test'
import express from 'express'
import jwt from 'jsonwebtoken'
import { getJwtConfig } from '../config/jwt.js'
import pool from '../config/db.js'
import managerAnalyticsRoutes from './managerAnalyticsRoutes.js'

const userIdByRole = {
    EMPLOYEE: 1001,
    MANAGER: 1002,
    ADMIN: 1003,
}

const makeToken = (role) => {
    const config = getJwtConfig()
    return jwt.sign(
        {
            user_id: userIdByRole[role],
            username: 'manager-analytics-test',
            role,
            token_type: 'access',
        },
        config.accessSecret,
        { algorithm: 'HS256', expiresIn: '5m' },
    )
}

const startTestServer = async (t, execute) => {
    t.mock.method(pool, 'execute', execute)
    const app = express()
    app.use('/api/manager', managerAnalyticsRoutes)
    const server = app.listen(0, '127.0.0.1')
    await new Promise((resolve, reject) => {
        server.once('listening', resolve)
        server.once('error', reject)
    })
    t.after(
        () =>
            new Promise((resolve, reject) =>
                server.close((error) => (error ? reject(error) : resolve())),
            ),
    )
    return `http://127.0.0.1:${server.address().port}`
}

const userForId = (userId) => {
    const role = Object.entries(userIdByRole).find(
        ([, id]) => id === Number(userId),
    )?.[0]
    return role
        ? [{
            user_id: Number(userId),
            username: `${role.toLowerCase()}-analytics-test`,
            role,
            account_status: 'ACTIVE',
        }]
        : []
}

test('MANAGER can access selected-period dashboard and finalized-payroll reports', async (t) => {
    const statements = []
    const baseUrl = await startTestServer(t, async (sql, params = []) => {
        const statement = sql.replace(/\s+/g, ' ').trim().toLowerCase()
        statements.push({ statement, params })
        if (statement.includes('from users')) {
            return [userForId(params[0])]
        }
        if (statement.includes('from employees e')) {
            return [[{
                total_employees: '5',
                active_employees: '3',
                on_leave_employees: '1',
                resigned_employees: '1',
            }]]
        }
        if (statement.includes('from shifts s')) {
            return [[{ published_shift_count: '7' }]]
        }
        if (statement.includes('from payrolls')) {
            return [[{
                finalized_payroll_count: '2',
                total_gross_salary: '1300000.00',
                total_deductions: '50000.00',
                total_net_salary: '1250000.00',
            }]]
        }
        throw new Error(`Unexpected SQL in manager analytics test: ${statement}`)
    })
    const headers = {
        authorization: `Bearer ${makeToken('MANAGER')}`,
    }

    const dashboardResponse = await fetch(
        `${baseUrl}/api/manager/dashboard?month=2026-03`,
        { headers },
    )
    assert.equal(dashboardResponse.status, 200)
    const dashboard = (await dashboardResponse.json()).data
    assert.deepEqual(dashboard.personnel, {
        total_employees: 5,
        active_employees: 3,
        on_leave_employees: 1,
        resigned_employees: 1,
    })
    assert.equal(dashboard.published_shift_count, 7)
    assert.equal(dashboard.start_date, '2026-03-01')
    assert.equal(dashboard.end_date, '2026-03-31')

    const reportResponse = await fetch(
        `${baseUrl}/api/manager/reports?month=2026-03`,
        { headers },
    )
    assert.equal(reportResponse.status, 200)
    assert.deepEqual((await reportResponse.json()).data, {
        month: '2026-03',
        start_date: '2026-03-01',
        end_date: '2026-03-31',
        finalized_payroll_count: 2,
        total_gross_salary: 1300000,
        total_deductions: 50000,
        total_net_salary: 1250000,
    })

    const scheduleQuery = statements.find((item) =>
        item.statement.includes('from shifts s'),
    )
    assert.deepEqual(scheduleQuery.params, ['2026-03-01', '2026-03-31'])
    assert.match(
        scheduleQuery.statement,
        /count\(distinct s\.shift_id\)/,
    )
    assert.match(scheduleQuery.statement, /ws\.is_published = true/)
    assert.match(scheduleQuery.statement, /s\.shift_status = 'published'/)

    const payrollQuery = statements.find((item) =>
        item.statement.includes('from payrolls'),
    )
    assert.deepEqual(payrollQuery.params, ['2026-03-01', '2026-03-31'])
    assert.match(
        payrollQuery.statement,
        /payment_status in \('finalized', 'paid'\)/,
    )
    assert.doesNotMatch(payrollQuery.statement, /\bjoin\b/)
})

test('dashboard and report APIs reject non-managers and unauthenticated requests', async (t) => {
    const analyticsQueries = []
    const baseUrl = await startTestServer(t, async (sql, params = []) => {
        const statement = sql.replace(/\s+/g, ' ').trim().toLowerCase()
        if (statement.includes('from users')) {
            return [userForId(params[0])]
        }
        analyticsQueries.push(statement)
        return [[]]
    })

    for (const endpoint of ['dashboard', 'reports']) {
        const path = `${baseUrl}/api/manager/${endpoint}?month=2026-03`
        assert.equal((await fetch(path)).status, 401)

        for (const role of ['EMPLOYEE', 'ADMIN']) {
            const response = await fetch(path, {
                headers: { authorization: `Bearer ${makeToken(role)}` },
            })
            assert.equal(response.status, 403)
        }
    }
    assert.deepEqual(analyticsQueries, [])
})

test('manager analytics validates the reporting month and returns empty aggregates', async (t) => {
    const analyticsQueries = []
    const baseUrl = await startTestServer(t, async (sql, params = []) => {
        const statement = sql.replace(/\s+/g, ' ').trim().toLowerCase()
        if (statement.includes('from users')) {
            return [userForId(params[0])]
        }
        analyticsQueries.push({ statement, params })
        if (statement.includes('from employees e')) {
            return [[{
                total_employees: 0,
                active_employees: 0,
                on_leave_employees: 0,
                resigned_employees: 0,
            }]]
        }
        if (statement.includes('from shifts s')) {
            return [[{ published_shift_count: 0 }]]
        }
        if (statement.includes('from payrolls')) {
            return [[{
                finalized_payroll_count: 0,
                total_gross_salary: '0.00',
                total_deductions: '0.00',
                total_net_salary: '0.00',
            }]]
        }
        throw new Error(`Unexpected SQL in empty-period test: ${statement}`)
    })
    const headers = {
        authorization: `Bearer ${makeToken('MANAGER')}`,
    }

    const invalidPeriod = await fetch(
        `${baseUrl}/api/manager/reports?month=2026-13`,
        { headers },
    )
    assert.equal(invalidPeriod.status, 400)
    assert.deepEqual(analyticsQueries, [])

    const dashboardResponse = await fetch(
        `${baseUrl}/api/manager/dashboard?month=2026-02`,
        { headers },
    )
    assert.equal(dashboardResponse.status, 200)
    assert.equal(
        (await dashboardResponse.json()).data.end_date,
        '2026-02-28',
    )
    const reportResponse = await fetch(
        `${baseUrl}/api/manager/reports?month=2026-02`,
        { headers },
    )
    assert.equal(reportResponse.status, 200)
    const report = (await reportResponse.json()).data
    assert.equal(report.finalized_payroll_count, 0)
    assert.equal(report.total_net_salary, 0)
    assert.equal(analyticsQueries.length, 3)
})
