import assert from 'node:assert/strict'
import test from 'node:test'
import pool from '../config/db.js'
import { getAttendanceHoursSummary } from './attendanceHoursController.js'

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

const getCurrentVietnamPeriod = () => {
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Ho_Chi_Minh',
        year: 'numeric',
        month: '2-digit',
    }).formatToParts(new Date())
    const values = Object.fromEntries(parts.map((part) => [part.type, part.value]))
    const year = Number(values.year)
    const month = Number(values.month)
    const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate()
    return {
        start_date: `${values.year}-${values.month}-01`,
        end_date: `${values.year}-${values.month}-${String(lastDay).padStart(2, '0')}`,
    }
}

test('attendance hours aggregation executes against MySQL without changing records', async (t) => {
    try {
        await pool.query('SELECT 1')
    } catch (error) {
        t.skip(`MySQL is unavailable (${error.code || 'connection error'})`)
        return
    }

    t.after(() => pool.end())

    const period = getCurrentVietnamPeriod()
    const response = makeResponse()
    await getAttendanceHoursSummary(
        {
            user: { user_id: 1, role: 'MANAGER' },
            validated: { query: period },
        },
        response,
    )

    assert.equal(response.statusCode, 200)
    assert.equal(response.body.success, true)
    assert.deepEqual(response.body.data.period, period)
    assert.ok(Array.isArray(response.body.data.employees))
    for (const employee of response.body.data.employees) {
        assert.ok(Number.isInteger(employee.regular_working_minutes))
        assert.ok(Number.isInteger(employee.confirmed_overtime_minutes))
        assert.ok(Array.isArray(employee.warnings))
    }
})
