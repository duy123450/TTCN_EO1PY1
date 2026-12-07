import assert from 'node:assert/strict'
import test from 'node:test'
import express from 'express'
import jwt from 'jsonwebtoken'
import { getJwtConfig } from '../config/jwt.js'
import pool from '../config/db.js'
import salaryConfigRoutes from './salaryConfigRoutes.js'

const userIds = { MANAGER: 1101, EMPLOYEE: 1102, ADMIN: 1103 }

const makeToken = (role) =>
    jwt.sign(
        {
            user_id: userIds[role],
            username: `${role.toLowerCase()}-salary-test`,
            role,
            token_type: 'access',
        },
        getJwtConfig().accessSecret,
        { algorithm: 'HS256', expiresIn: '5m' },
    )

const startTestServer = async (t, initialConfigs = []) => {
    const state = {
        configs: structuredClone(initialConfigs),
        logs: [],
        nextId:
            Math.max(0, ...initialConfigs.map((config) => config.config_id)) + 1,
        snapshot: null,
    }

    t.mock.method(pool, 'execute', async (sql, params = []) => {
        const statement = sql.replace(/\s+/g, ' ').trim().toLowerCase()
        if (statement.startsWith('select user_id, username, role, account_status')) {
            const role = Object.entries(userIds).find(([, id]) => id === params[0])?.[0]
            return [
                role
                    ? [{
                        user_id: params[0],
                        username: `${role.toLowerCase()}-salary-test`,
                        role,
                        account_status: 'ACTIVE',
                    }]
                    : [],
            ]
        }
        if (statement.startsWith('select config_id, employee_type')) {
            return [[...state.configs]]
        }
        throw new Error(`Unexpected salary config pool SQL: ${statement}`)
    })

    const connection = {
        async execute(sql, params = []) {
            const statement = sql.replace(/\s+/g, ' ').trim().toLowerCase()
            if (statement.startsWith('select get_lock')) return [[{ acquired: 1 }]]
            if (statement.startsWith('select release_lock')) return [[{ released: 1 }]]
            if (statement.startsWith('select config_id, employee_type')) {
                return [[...state.configs]]
            }
            if (statement.startsWith('insert into salary_configs')) {
                const config = {
                    config_id: state.nextId++,
                    employee_type: params[0],
                    hourly_rate: params[1],
                    probation_hourly_rate: params[2],
                    effective_from: params[3],
                    effective_to: params[4],
                }
                state.configs.push(config)
                return [{ insertId: config.config_id }]
            }
            if (statement.startsWith('update salary_configs set employee_type')) {
                const config = state.configs.find(
                    (item) => item.config_id === params[5],
                )
                Object.assign(config, {
                    employee_type: params[0],
                    hourly_rate: params[1],
                    probation_hourly_rate: params[2],
                    effective_from: params[3],
                    effective_to: params[4],
                })
                return [{ affectedRows: 1 }]
            }
            if (statement.startsWith('update salary_configs set effective_to')) {
                const config = state.configs.find(
                    (item) => item.config_id === params[1],
                )
                config.effective_to = params[0]
                return [{ affectedRows: 1 }]
            }
            if (statement.startsWith('insert into activity_logs')) {
                state.logs.push(params)
                return [{ insertId: state.logs.length }]
            }
            throw new Error(`Unexpected salary config connection SQL: ${statement}`)
        },
        async beginTransaction() {
            state.snapshot = structuredClone(state.configs)
        },
        async commit() {
            state.snapshot = null
        },
        async rollback() {
            if (state.snapshot) state.configs = state.snapshot
            state.snapshot = null
        },
        release() {},
    }
    t.mock.method(pool, 'getConnection', async () => connection)

    const app = express()
    app.use(express.json())
    app.use('/api/salary-configs', salaryConfigRoutes)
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
    return {
        baseUrl: `http://127.0.0.1:${server.address().port}/api/salary-configs`,
        state,
    }
}

const request = (url, role, options = {}) =>
    fetch(url, {
        ...options,
        headers: {
            Authorization: `Bearer ${makeToken(role)}`,
            ...(options.body ? { 'Content-Type': 'application/json' } : {}),
            ...options.headers,
        },
    })

const validConfig = (overrides = {}) => ({
    employee_type: 'PART_TIME',
    hourly_rate: 23000,
    probation_hourly_rate: 20000,
    effective_from: '2099-01-01',
    effective_to: null,
    ...overrides,
})

test('salary configuration management is restricted to MANAGER for every endpoint', async (t) => {
    const { baseUrl } = await startTestServer(t)
    const requests = [
        ['GET', baseUrl],
        ['POST', baseUrl, validConfig()],
        ['PUT', `${baseUrl}/1`, validConfig()],
        ['PATCH', `${baseUrl}/1/effective-period`, { effective_to: null }],
    ]

    for (const role of ['EMPLOYEE', 'ADMIN']) {
        for (const [method, url, body] of requests) {
            const response = await request(url, role, {
                method,
                ...(body ? { body: JSON.stringify(body) } : {}),
            })
            assert.equal(response.status, 403, `${role} ${method} ${url}`)
        }
    }
})

test('manager can list and create configurations with an audit record', async (t) => {
    const { baseUrl, state } = await startTestServer(t)
    const initial = await request(baseUrl, 'MANAGER')
    assert.equal(initial.status, 200)
    assert.deepEqual((await initial.json()).data, [])

    const response = await request(baseUrl, 'MANAGER', {
        method: 'POST',
        body: JSON.stringify(validConfig()),
    })
    assert.equal(response.status, 201)
    const body = await response.json()
    assert.equal(body.data.config_id, 1)
    assert.equal(body.data.hourly_rate, 23000)
    assert.equal(state.configs.length, 1)
    assert.equal(state.logs.length, 1)
    assert.equal(state.logs[0][1], 'SALARY_CONFIG_CREATED')
    assert.equal(state.logs[0][3], null)

    const listed = await request(baseUrl, 'MANAGER')
    assert.equal(listed.status, 200)
    assert.deepEqual((await listed.json()).data, [body.data])
})

test('invalid rates and invalid or reversed dates are rejected before writes', async (t) => {
    const { baseUrl, state } = await startTestServer(t)
    const invalidConfigs = [
        validConfig({ hourly_rate: -1 }),
        validConfig({ probation_hourly_rate: 100000000 }),
        validConfig({ effective_from: '2099-02-29' }),
        validConfig({ effective_from: '2099-02-02', effective_to: '2099-02-01' }),
        validConfig({ hourly_rate: 100.123 }),
    ]

    for (const config of invalidConfigs) {
        const response = await request(baseUrl, 'MANAGER', {
            method: 'POST',
            body: JSON.stringify(config),
        })
        assert.equal(response.status, 400)
    }
    assert.equal(state.configs.length, 0)
    assert.equal(state.logs.length, 0)
})

test('valid decimal rates are accepted and an edit cannot backdate a future configuration', async (t) => {
    const { baseUrl } = await startTestServer(t)
    const created = await request(baseUrl, 'MANAGER', {
        method: 'POST',
        body: JSON.stringify(validConfig({ hourly_rate: 23000.25 })),
    })
    assert.equal(created.status, 201)

    const backdated = await request(`${baseUrl}/1`, 'MANAGER', {
        method: 'PUT',
        body: JSON.stringify(
            validConfig({
                hourly_rate: 24000,
                effective_from: '2020-01-01',
            }),
        ),
    })
    assert.equal(backdated.status, 409)
})

test('period adjustments reject invalid date ranges and overlaps', async (t) => {
    const current = {
        config_id: 1,
        ...validConfig({
            effective_from: '2099-01-01',
            effective_to: '2099-12-31',
        }),
    }
    const other = {
        config_id: 2,
        ...validConfig({
            effective_from: '2100-01-01',
            effective_to: '2100-12-31',
        }),
    }
    const { baseUrl, state } = await startTestServer(t, [current, other])

    const reversed = await request(
        `${baseUrl}/1/effective-period`,
        'MANAGER',
        {
            method: 'PATCH',
            body: JSON.stringify({ effective_to: '2098-12-31' }),
        },
    )
    assert.equal(reversed.status, 400)

    const overlap = await request(
        `${baseUrl}/1/effective-period`,
        'MANAGER',
        {
            method: 'PATCH',
            body: JSON.stringify({ effective_to: '2100-01-01' }),
        },
    )
    assert.equal(overlap.status, 409)
    assert.equal(state.configs[0].effective_to, '2099-12-31')
})

test('overlapping periods conflict while adjacent periods preserve history', async (t) => {
    const historical = {
        config_id: 7,
        ...validConfig({
            hourly_rate: 21000,
            effective_from: '2099-01-01',
            effective_to: '2099-06-30',
        }),
    }
    const { baseUrl, state } = await startTestServer(t, [historical])
    const overlapping = await request(baseUrl, 'MANAGER', {
        method: 'POST',
        body: JSON.stringify(
            validConfig({ effective_from: '2099-06-30' }),
        ),
    })
    assert.equal(overlapping.status, 409)

    const adjacent = await request(baseUrl, 'MANAGER', {
        method: 'POST',
        body: JSON.stringify(
            validConfig({ effective_from: '2099-07-01' }),
        ),
    })
    assert.equal(adjacent.status, 201)
    assert.equal(state.configs.length, 2)
    assert.equal(state.configs[0].hourly_rate, 21000)
    assert.equal(state.configs[0].effective_to, '2099-06-30')
    assert.equal(state.logs.length, 1)
})

test('future configurations can be updated and effective periods adjusted with audit history', async (t) => {
    const { baseUrl, state } = await startTestServer(t)
    const createResponse = await request(baseUrl, 'MANAGER', {
        method: 'POST',
        body: JSON.stringify(validConfig()),
    })
    const created = (await createResponse.json()).data
    const updated = await request(`${baseUrl}/${created.config_id}`, 'MANAGER', {
        method: 'PUT',
        body: JSON.stringify(validConfig({ hourly_rate: 24000 })),
    })
    assert.equal(updated.status, 200)
    assert.equal((await updated.json()).data.hourly_rate, 24000)

    const period = await request(
        `${baseUrl}/${created.config_id}/effective-period`,
        'MANAGER',
        {
            method: 'PATCH',
            body: JSON.stringify({ effective_to: '2099-12-31' }),
        },
    )
    assert.equal(period.status, 200)
    assert.equal(state.configs[0].hourly_rate, 24000)
    assert.equal(state.configs[0].effective_to, '2099-12-31')
    assert.deepEqual(
        state.logs.map((log) => log[1]),
        [
            'SALARY_CONFIG_CREATED',
            'SALARY_CONFIG_UPDATED',
            'SALARY_CONFIG_PERIOD_UPDATED',
        ],
    )
})

test('ending a period validates its range and does not permit editing historical configurations', async (t) => {
    const historical = {
        config_id: 12,
        ...validConfig({
            effective_from: '2020-01-01',
            effective_to: '2020-12-31',
        }),
    }
    const { baseUrl, state } = await startTestServer(t, [historical])
    const update = await request(`${baseUrl}/12`, 'MANAGER', {
        method: 'PUT',
        body: JSON.stringify(validConfig({ hourly_rate: 25000 })),
    })
    assert.equal(update.status, 409)
    const period = await request(
        `${baseUrl}/12/effective-period`,
        'MANAGER',
        {
            method: 'PATCH',
            body: JSON.stringify({ effective_to: null }),
        },
    )
    assert.equal(period.status, 409)
    assert.equal(state.configs[0].hourly_rate, 23000)
    assert.equal(state.configs[0].effective_to, '2020-12-31')
    assert.equal(state.logs.length, 0)
})
