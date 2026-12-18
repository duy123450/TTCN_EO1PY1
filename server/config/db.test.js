import assert from 'node:assert/strict'
import test from 'node:test'
import { getSslOptions } from './db.js'

test('keeps TLS optional for local development', () => {
    assert.equal(getSslOptions({ NODE_ENV: 'development' }), undefined)
    assert.equal(
        getSslOptions({ DB_SSL: 'false', NODE_ENV: 'development' }),
        undefined,
    )
})

test('requires TLS when running in production', () => {
    assert.throws(
        () => getSslOptions({ NODE_ENV: 'production' }),
        /DB_SSL must be set to "true" in production/,
    )
})

test('enables verified TLS 1.2+ and supports a PEM CA from the environment', () => {
    assert.deepEqual(
        getSslOptions({
            DB_SSL: 'true',
            DB_SSL_CA: '-----BEGIN CERTIFICATE-----\\ntrusted-root\\n-----END CERTIFICATE-----',
            NODE_ENV: 'production',
        }),
        {
            rejectUnauthorized: true,
            verifyIdentity: true,
            minVersion: 'TLSv1.2',
            ca: '-----BEGIN CERTIFICATE-----\ntrusted-root\n-----END CERTIFICATE-----',
        },
    )
})

test('rejects invalid TLS settings and a CA without TLS enabled', () => {
    assert.throws(
        () => getSslOptions({ DB_SSL: 'yes', NODE_ENV: 'development' }),
        /DB_SSL must be set to "true" or "false"/,
    )
    assert.throws(
        () =>
            getSslOptions({
                DB_SSL_CA: '-----BEGIN CERTIFICATE-----',
                NODE_ENV: 'development',
            }),
        /DB_SSL_CA requires DB_SSL=true/,
    )
})
