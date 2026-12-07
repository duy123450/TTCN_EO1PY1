import assert from 'node:assert/strict'
import test from 'node:test'
import {
    validateSeedTarget,
    vietnamLocalToUtcMysql,
} from './seed-dev-data.js'

test('only accepts the configured local development database target', () => {
    assert.doesNotThrow(() =>
        validateSeedTarget({
            host: 'localhost',
            port: 3306,
            database: 'crane_tea_hrm',
        }),
    )
    assert.throws(
        () =>
            validateSeedTarget({
                host: 'db.example.com',
                port: 3306,
                database: 'crane_tea_hrm',
            }),
        /loopback MySQL host/,
    )
    assert.throws(
        () =>
            validateSeedTarget({
                host: 'localhost',
                port: 3306,
                database: 'production',
            }),
        /requires localhost/,
    )
})

test('converts Vietnam local attendance time to UTC, including midnight rollover', () => {
    assert.equal(
        vietnamLocalToUtcMysql('2026-12-03', '10:00:00'),
        '2026-12-03 03:00:00',
    )
    assert.equal(
        vietnamLocalToUtcMysql('2026-12-03', '02:00:00'),
        '2026-12-02 19:00:00',
    )
    assert.throws(
        () => vietnamLocalToUtcMysql('2026-02-30', '10:00:00'),
        /Invalid Vietnam local date\/time/,
    )
})
