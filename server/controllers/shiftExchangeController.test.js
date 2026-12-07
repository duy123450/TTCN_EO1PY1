import assert from 'node:assert/strict'
import test from 'node:test'
import pool from '../config/db.js'
import {
    confirmShiftExchange,
    createShiftExchange,
    listShiftExchanges,
    volunteerForShiftExchange,
} from './shiftExchangeController.js'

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

const createState = () => ({
    employees: [
        { employee_id: 1, user_id: 101, user_role: 'EMPLOYEE', full_name: 'Lan' },
        { employee_id: 2, user_id: 102, user_role: 'EMPLOYEE', full_name: 'Minh' },
        { employee_id: 3, user_id: 103, user_role: 'EMPLOYEE', full_name: 'An' },
    ],
    shifts: [
        {
            shift_id: 10,
            employee_id: 1,
            work_date: '2026-12-10',
            start_time: '09:00:00',
            end_time: '17:00:00',
            shift_status: 'PUBLISHED',
        },
    ],
    exchanges: [],
    logs: [],
    weekPublished: true,
    nextShiftId: 30,
    lockTails: new Map(),
})

const timePart = (dateTime) => dateTime?.slice(11) ?? null
const datePart = (dateTime) => dateTime?.slice(0, 10) ?? null

const createConnection = (state) => {
    const releases = []
    const locked = new Set()
    const acquire = async (key) => {
        if (locked.has(key)) return
        const previous = state.lockTails.get(key) ?? Promise.resolve()
        let release
        const pending = new Promise((resolve) => {
            release = resolve
        })
        state.lockTails.set(key, previous.then(() => pending))
        await previous
        locked.add(key)
        releases.push(() => {
            locked.delete(key)
            release()
        })
    }

    return {
        async beginTransaction() {},
        async commit() {
            releases.splice(0).reverse().forEach((release) => release())
        },
        async rollback() {
            releases.splice(0).reverse().forEach((release) => release())
        },
        release() {},
        async execute(sql, params = []) {
            const statement = sql.replace(/\s+/g, ' ').trim().toLowerCase()

            if (statement.includes('from employees e') && statement.includes('where u.user_id = ?')) {
                const employee = state.employees.find(
                    (row) =>
                        row.user_id === params[0] &&
                        row.user_role === 'EMPLOYEE',
                )
                if (employee && statement.includes('for update')) {
                    await acquire(`employee:${employee.employee_id}`)
                }
                return [[employee ? { ...employee } : undefined].filter(Boolean)]
            }
            if (statement.includes('from employees e') && statement.includes('where e.employee_id in')) {
                for (const employeeId of [...params].sort((a, b) => a - b)) {
                    await acquire(`employee:${employeeId}`)
                }
                return [
                    state.employees
                        .filter((employee) => params.includes(employee.employee_id))
                        .map((employee) => ({ ...employee })),
                ]
            }
            if (statement.startsWith('select is_published')) {
                return [[{ is_published: state.weekPublished ? 1 : 0 }]]
            }
            if (statement.startsWith('select shift_id, employee_id, date_format(work_date')) {
                const shift = state.shifts.find(
                    (item) => item.shift_id === params[0],
                )
                if (shift && statement.includes('for update')) {
                    await acquire(`shift:${shift.shift_id}`)
                }
                return [[shift ? { ...shift } : undefined].filter(Boolean)]
            }
            if (statement.startsWith('select requester_id, replacement_id from shift_switches')) {
                const exchange = state.exchanges.find(
                    (item) => item.switch_id === params[0],
                )
                return [[exchange
                    ? {
                          requester_id: exchange.requester_id,
                          replacement_id: exchange.replacement_id,
                      }
                    : undefined].filter(Boolean)]
            }
            if (statement.startsWith('select switch_id, shift_id, requester_id, replacement_id')) {
                const exchange = state.exchanges.find(
                    (item) => item.switch_id === params[0],
                )
                if (exchange) await acquire(`switch:${exchange.switch_id}`)
                return [[exchange
                    ? {
                          ...exchange,
                          requested_start_at: exchange.start_at,
                          requested_end_at: exchange.end_at,
                      }
                    : undefined].filter(Boolean)]
            }
            if (statement.startsWith('select switch_id from shift_switches where requester_id')) {
                const [requesterId, endAt, startAt] = params
                return [[
                    ...state.exchanges
                        .filter(
                            (exchange) =>
                                exchange.requester_id === requesterId &&
                                exchange.status === 'PENDING' &&
                                exchange.start_at < endAt &&
                                exchange.end_at > startAt,
                        )
                        .map(({ switch_id }) => ({ switch_id })),
                ]]
            }
            if (statement.startsWith('select shift_id from shifts')) {
                const [employeeId, workDate, endTime, startTime] = params
                return [[
                    ...state.shifts
                        .filter(
                            (shift) =>
                                shift.employee_id === employeeId &&
                                shift.work_date === workDate &&
                                shift.shift_status !== 'CANCELLED' &&
                                shift.start_time < endTime &&
                                shift.end_time > startTime,
                        )
                        .slice(0, 1)
                        .map(({ shift_id }) => ({ shift_id })),
                ]]
            }
            if (statement.startsWith('select switch_id, date_format(start_time')) {
                const [shiftId, excludedId] = params
                return [[
                    ...state.exchanges
                        .filter(
                            (exchange) =>
                                exchange.shift_id === shiftId &&
                                exchange.switch_id !== excludedId &&
                                exchange.status === 'PENDING',
                        )
                        .map((exchange) => ({
                            switch_id: exchange.switch_id,
                            requested_start_at: exchange.start_at,
                            requested_end_at: exchange.end_at,
                        })),
                ]]
            }
            if (statement.startsWith('insert into shift_switches')) {
                const [
                    shiftId,
                    requesterId,
                    startAt,
                    endAt,
                    originalStart,
                    originalEnd,
                ] = params
                const switchId = 20 + state.exchanges.length
                state.exchanges.push({
                    switch_id: switchId,
                    shift_id: shiftId,
                    requester_id: requesterId,
                    replacement_id: null,
                    start_at: startAt,
                    end_at: endAt,
                    replacement_start_at: null,
                    replacement_end_at: null,
                    original_start_time: originalStart,
                    original_end_time: originalEnd,
                    requester_confirmed_at: null,
                    replacement_confirmed_at: null,
                    status: 'PENDING',
                })
                return [{ insertId: switchId, affectedRows: 1 }]
            }
            if (statement.startsWith('update shift_switches set replacement_id')) {
                const [replacementId, startAt, endAt, switchId] = params
                const exchange = state.exchanges.find(
                    (item) => item.switch_id === switchId,
                )
                if (
                    !exchange ||
                    exchange.status !== 'PENDING' ||
                    exchange.replacement_id != null
                ) {
                    return [{ affectedRows: 0 }]
                }
                exchange.replacement_id = replacementId
                exchange.replacement_start_at = startAt
                exchange.replacement_end_at = endAt
                return [{ affectedRows: 1 }]
            }
            if (statement.startsWith('update shift_switches set status = \'cancelled\'')) {
                const exchange = state.exchanges.find(
                    (item) => item.switch_id === params[0],
                )
                if (!exchange || exchange.status !== 'PENDING') {
                    return [{ affectedRows: 0 }]
                }
                exchange.status = 'CANCELLED'
                return [{ affectedRows: 1 }]
            }
            if (statement.startsWith('update shift_switches set status = \'rejected\'')) {
                const exchange = state.exchanges.find(
                    (item) => item.switch_id === params[0],
                )
                if (!exchange || exchange.status !== 'PENDING') {
                    return [{ affectedRows: 0 }]
                }
                exchange.status = 'REJECTED'
                return [{ affectedRows: 1 }]
            }
            if (statement.startsWith('update shift_switches set requester_confirmed_at = utc_timestamp()')) {
                const exchange = state.exchanges.find(
                    (item) => item.switch_id === params[0],
                )
                if (!exchange || exchange.status !== 'PENDING') {
                    return [{ affectedRows: 0 }]
                }
                exchange.requester_confirmed_at = 'confirmed'
                return [{ affectedRows: 1 }]
            }
            if (statement.startsWith('update shift_switches set replacement_confirmed_at = utc_timestamp()')) {
                const exchange = state.exchanges.find(
                    (item) => item.switch_id === params[0],
                )
                if (!exchange || exchange.status !== 'PENDING') {
                    return [{ affectedRows: 0 }]
                }
                exchange.replacement_confirmed_at = 'confirmed'
                return [{ affectedRows: 1 }]
            }
            if (statement.startsWith('update shifts set shift_status = \'cancelled\'')) {
                const [shiftId, employeeId] = params
                const shift = state.shifts.find(
                    (item) =>
                        item.shift_id === shiftId &&
                        item.employee_id === employeeId &&
                        item.shift_status === 'PUBLISHED',
                )
                if (!shift) return [{ affectedRows: 0 }]
                shift.shift_status = 'CANCELLED'
                return [{ affectedRows: 1 }]
            }
            if (statement.startsWith('insert into shifts')) {
                const [employeeId, workDate, startTime, endTime] = params
                const shift = {
                    shift_id: state.nextShiftId++,
                    employee_id: employeeId,
                    work_date: workDate,
                    start_time: startTime,
                    end_time: endTime,
                    shift_status: 'PUBLISHED',
                }
                state.shifts.push(shift)
                return [{ insertId: shift.shift_id, affectedRows: 1 }]
            }
            if (statement.startsWith('update shift_switches set shift_id')) {
                const [shiftId, startTime, endTime, switchId] = params
                const exchange = state.exchanges.find(
                    (item) => item.switch_id === switchId,
                )
                if (!exchange || exchange.status !== 'PENDING') {
                    return [{ affectedRows: 0 }]
                }
                exchange.shift_id = shiftId
                exchange.original_start_time = startTime
                exchange.original_end_time = endTime
                return [{ affectedRows: 1 }]
            }
            if (statement.startsWith('update shift_switches set status = \'accepted\'')) {
                const [switchId, replacementId] = params
                const exchange = state.exchanges.find(
                    (item) => item.switch_id === switchId,
                )
                if (
                    !exchange ||
                    exchange.status !== 'PENDING' ||
                    exchange.replacement_id !== replacementId
                ) {
                    return [{ affectedRows: 0 }]
                }
                exchange.status = 'ACCEPTED'
                exchange.requester_confirmed_at ??= 'confirmed'
                exchange.replacement_confirmed_at ??= 'confirmed'
                return [{ affectedRows: 1 }]
            }
            if (statement.startsWith('insert into activity_logs')) {
                state.logs.push(params)
                return [{ affectedRows: 1 }]
            }
            if (statement.startsWith('select ss.switch_id')) {
                const [requesterId, replacementId, switchId] = params
                const exchange = state.exchanges.find(
                    (item) => item.switch_id === switchId,
                )
                if (!exchange) return [[]]
                const requester = state.employees.find(
                    (employee) => employee.employee_id === exchange.requester_id,
                )
                const replacement = state.employees.find(
                    (employee) => employee.employee_id === exchange.replacement_id,
                )
                return [[{
                    switch_id: exchange.switch_id,
                    shift_id: exchange.shift_id,
                    requester_id: exchange.requester_id,
                    replacement_id: exchange.replacement_id,
                    work_date: datePart(exchange.start_at),
                    requested_start_time: timePart(exchange.start_at).slice(0, 5),
                    requested_end_time: timePart(exchange.end_at).slice(0, 5),
                    replacement_start_time: timePart(exchange.replacement_start_at)?.slice(0, 5),
                    replacement_end_time: timePart(exchange.replacement_end_at)?.slice(0, 5),
                    status: exchange.status,
                    requester_confirmed: Boolean(exchange.requester_confirmed_at),
                    replacement_confirmed: Boolean(exchange.replacement_confirmed_at),
                    is_requester: requesterId === exchange.requester_id,
                    is_replacement: replacementId === exchange.replacement_id,
                    requester_name: requester.full_name,
                    replacement_name: replacement?.full_name ?? null,
                }]]
            }

            throw new Error(`Unexpected exchange test SQL: ${statement}`)
        },
    }
}

const installConnection = (t, state) =>
    t.mock.method(pool, 'getConnection', async () => createConnection(state))

const requestFor = (userId, body, switchId = 20) => ({
    user: { user_id: userId, role: 'EMPLOYEE' },
    validated: {
        params: { switch_id: switchId },
        body,
        query: { week_start: '2026-12-07', week_end: '2026-12-13' },
    },
})

const makeExchange = ({
    switchId = 20,
    replacementId = null,
    requestedStart = '09:00:00',
    requestedEnd = '17:00:00',
    replacementStart = null,
    replacementEnd = null,
    requesterConfirmedAt = null,
    replacementConfirmedAt = null,
    status = 'PENDING',
} = {}) => ({
    switch_id: switchId,
    shift_id: 10,
    requester_id: 1,
    replacement_id: replacementId,
    start_at: `2026-12-10 ${requestedStart}`,
    end_at: `2026-12-10 ${requestedEnd}`,
    replacement_start_at: replacementStart
        ? `2026-12-10 ${replacementStart}`
        : null,
    replacement_end_at: replacementEnd
        ? `2026-12-10 ${replacementEnd}`
        : null,
    original_start_time: '09:00:00',
    original_end_time: '17:00:00',
    requester_confirmed_at: requesterConfirmedAt,
    replacement_confirmed_at: replacementConfirmedAt,
    status,
})

const createBody = (startTime, endTime) => ({
    shift_id: 10,
    start_time: startTime,
    end_time: endTime,
})

test('employee can create full-shift and partial shift exchange requests', async (t) => {
    const database = { state: createState() }
    t.mock.method(pool, 'getConnection', async () =>
        createConnection(database.state),
    )
    for (const [startTime, endTime] of [
        ['09:00:00', '17:00:00'],
        ['10:30:00', '12:00:00'],
    ]) {
        database.state = createState()
        const { state } = database
        const response = makeResponse()

        await createShiftExchange(
            requestFor(101, createBody(startTime, endTime)),
            response,
        )

        assert.equal(response.statusCode, 201)
        assert.equal(response.body.data.requester_id, 1)
        assert.equal(state.exchanges[0].requester_id, 1)
        assert.equal(state.exchanges[0].start_at, `2026-12-10 ${startTime}`)
        assert.equal(state.exchanges[0].end_at, `2026-12-10 ${endTime}`)
        assert.equal(state.exchanges[0].replacement_id, null)
        assert.equal(state.exchanges[0].status, 'PENDING')
        assert.equal(state.shifts.length, 1)
        assert.equal(state.logs[0][1], 'SHIFT_EXCHANGE_REQUESTED')
    }
})

test('employee cannot request an exchange for another employee shift', async (t) => {
    const state = createState()
    state.shifts[0].employee_id = 2
    installConnection(t, state)
    const response = makeResponse()

    await createShiftExchange(
        requestFor(101, createBody('09:00:00', '17:00:00')),
        response,
    )

    assert.equal(response.statusCode, 404)
    assert.equal(state.exchanges.length, 0)
    assert.equal(state.shifts[0].shift_status, 'PUBLISHED')
})

test('employee cannot request an interval outside the assigned shift', async (t) => {
    const state = createState()
    installConnection(t, state)
    const response = makeResponse()

    await createShiftExchange(
        requestFor(101, createBody('08:00:00', '10:00:00')),
        response,
    )

    assert.equal(response.statusCode, 400)
    assert.equal(state.exchanges.length, 0)
})

test('employees can view available requests from other employees', async (t) => {
    const state = createState()
    const queries = []
    t.mock.method(pool, 'execute', async (sql, params) => {
        const statement = sql.replace(/\s+/g, ' ').trim().toLowerCase()
        queries.push({ statement, params })
        if (statement.startsWith('select e.employee_id')) {
            return [[{ employee_id: 2, user_id: 102, user_role: 'EMPLOYEE' }]]
        }
        return [[{
            switch_id: 20,
            requester_id: 1,
            replacement_id: null,
            status: 'PENDING',
            requester_name: 'Lan',
            is_requester: 0,
            is_replacement: 0,
        }]]
    })
    const response = makeResponse()

    await listShiftExchanges(requestFor(102, {}), response)

    assert.equal(response.statusCode, 200)
    assert.equal(response.body.data[0].requester_name, 'Lan')
    assert.equal(response.body.data[0].is_requester, false)
    assert.match(queries[1].statement, /s\.shift_status = 'published'/)
    assert.match(queries[1].statement, /weekly_schedules/)
    assert.deepEqual(queries[1].params.slice(2, 4), [
        '2026-12-07',
        '2026-12-13',
    ])
})

test('employee cannot volunteer for their own exchange request', async (t) => {
    const state = createState()
    state.exchanges.push(makeExchange())
    installConnection(t, state)
    const response = makeResponse()

    await volunteerForShiftExchange(
        requestFor(101, {
            start_time: '09:00:00',
            end_time: '17:00:00',
        }),
        response,
    )

    assert.equal(response.statusCode, 403)
    assert.equal(state.exchanges[0].replacement_id, null)
    assert.equal(state.shifts.length, 1)
})

test('volunteer interval must be contained in the request and avoid existing shifts', async (t) => {
    const outOfRangeState = createState()
    outOfRangeState.exchanges.push(
        makeExchange({ requestedStart: '10:00:00', requestedEnd: '14:00:00' }),
    )
    installConnection(t, outOfRangeState)
    const outOfRangeResponse = makeResponse()

    await volunteerForShiftExchange(
        requestFor(102, {
            start_time: '09:00:00',
            end_time: '11:00:00',
        }),
        outOfRangeResponse,
    )

    assert.equal(outOfRangeResponse.statusCode, 400)
    assert.equal(outOfRangeState.exchanges[0].replacement_id, null)

    const overlapState = createState()
    overlapState.exchanges.push(makeExchange())
    overlapState.shifts.push({
        shift_id: 11,
        employee_id: 2,
        work_date: '2026-12-10',
        start_time: '12:00:00',
        end_time: '14:00:00',
        shift_status: 'PUBLISHED',
    })
    installConnection(t, overlapState)
    const overlapResponse = makeResponse()

    await volunteerForShiftExchange(
        requestFor(102, {
            start_time: '11:00:00',
            end_time: '13:00:00',
        }),
        overlapResponse,
    )

    assert.equal(overlapResponse.statusCode, 409)
    assert.equal(overlapState.exchanges[0].replacement_id, null)
})

test('exchange only updates schedules after both employees confirm and preserves remaining intervals', async (t) => {
    const state = createState()
    state.exchanges.push(
        makeExchange({
            replacementId: 2,
            requestedStart: '10:00:00',
            requestedEnd: '16:00:00',
            replacementStart: '11:00:00',
            replacementEnd: '13:00:00',
        }),
    )
    installConnection(t, state)

    const firstResponse = makeResponse()
    await confirmShiftExchange(
        requestFor(101, { decision: 'CONFIRM' }),
        firstResponse,
    )
    assert.equal(firstResponse.statusCode, 200)
    assert.equal(state.exchanges[0].status, 'PENDING')
    assert.deepEqual(
        state.shifts.map(({ shift_id }) => shift_id),
        [10],
    )
    assert.equal(state.shifts[0].shift_status, 'PUBLISHED')

    const secondResponse = makeResponse()
    await confirmShiftExchange(
        requestFor(102, { decision: 'CONFIRM' }),
        secondResponse,
    )
    assert.equal(secondResponse.statusCode, 200)
    assert.equal(state.exchanges[0].status, 'ACCEPTED')
    assert.equal(Boolean(state.exchanges[0].requester_confirmed_at), true)
    assert.equal(Boolean(state.exchanges[0].replacement_confirmed_at), true)

    const originalAssignments = state.shifts.filter(
        (shift) => shift.employee_id === 1 && shift.shift_status === 'PUBLISHED',
    )
    assert.deepEqual(
        originalAssignments.map(({ start_time, end_time }) => [
            start_time,
            end_time,
        ]),
        [
            ['09:00:00', '11:00:00'],
            ['13:00:00', '17:00:00'],
        ],
    )
    const replacementAssignments = state.shifts.filter(
        (shift) => shift.employee_id === 2 && shift.shift_status === 'PUBLISHED',
    )
    assert.deepEqual(
        replacementAssignments.map(({ start_time, end_time }) => [
            start_time,
            end_time,
        ]),
        [['11:00:00', '13:00:00']],
    )
    assert.equal(state.shifts.find((shift) => shift.shift_id === 10).shift_status, 'CANCELLED')
    assert.equal(
        state.logs.some((entry) => entry[1] === 'SHIFT_EXCHANGE_COMPLETED'),
        true,
    )
})

test('duplicate confirmation cannot process an exchange twice', async (t) => {
    const state = createState()
    state.exchanges.push(
        makeExchange({
            replacementId: 2,
            replacementStart: '09:00:00',
            replacementEnd: '17:00:00',
            requesterConfirmedAt: 'confirmed',
        }),
    )
    installConnection(t, state)
    const response = makeResponse()

    await confirmShiftExchange(
        requestFor(101, { decision: 'CONFIRM' }),
        response,
    )

    assert.equal(response.statusCode, 409)
    assert.equal(state.exchanges[0].status, 'PENDING')
    assert.equal(state.shifts.length, 1)
})

test('declining a proposed exchange leaves the published schedule unchanged', async (t) => {
    const state = createState()
    state.exchanges.push(
        makeExchange({
            replacementId: 2,
            replacementStart: '09:00:00',
            replacementEnd: '17:00:00',
        }),
    )
    installConnection(t, state)
    const response = makeResponse()

    await confirmShiftExchange(
        requestFor(102, { decision: 'DECLINE' }),
        response,
    )

    assert.equal(response.statusCode, 200)
    assert.equal(state.exchanges[0].status, 'REJECTED')
    assert.equal(state.shifts.length, 1)
    assert.equal(state.shifts[0].shift_status, 'PUBLISHED')
})

test('simultaneous volunteers cannot claim the same request', async (t) => {
    const state = createState()
    state.exchanges.push(makeExchange())
    installConnection(t, state)

    const first = makeResponse()
    const second = makeResponse()
    await Promise.all([
        volunteerForShiftExchange(
            requestFor(102, {
                start_time: '09:00:00',
                end_time: '17:00:00',
            }),
            first,
        ),
        volunteerForShiftExchange(
            requestFor(103, {
                start_time: '09:00:00',
                end_time: '17:00:00',
            }),
            second,
        ),
    ])

    assert.deepEqual(
        [first.statusCode, second.statusCode].sort(),
        [200, 409],
    )
    assert.equal([2, 3].includes(state.exchanges[0].replacement_id), true)
    assert.equal(state.shifts.length, 1)
})
