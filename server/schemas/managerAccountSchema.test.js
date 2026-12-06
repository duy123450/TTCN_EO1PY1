import assert from 'node:assert/strict'
import test from 'node:test'
import {
    managerAccountCreateSchema,
    managerAccountIdParamsSchema,
    managerAccountStatusSchema,
} from './managerAccountSchema.js'

test('manager account creation accepts a non-empty username and password', () => {
    const result = managerAccountCreateSchema.safeParse({
        username: 'store.manager',
        password: 'initial-password',
    })
    assert.equal(result.success, true)
})

test('manager account creation rejects blank, oversized, and unexpected fields', () => {
    for (const body of [
        { username: '   ', password: 'password' },
        { username: 'x'.repeat(51), password: 'password' },
        { username: 'manager', password: '' },
        { username: 'manager', password: 'password', role: 'ADMIN' },
    ]) {
        assert.equal(managerAccountCreateSchema.safeParse(body).success, false)
    }
})

test('manager account IDs accept positive integer IDs only', () => {
    assert.equal(managerAccountIdParamsSchema.safeParse({ id: '12' }).success, true)
    for (const id of ['0', '-1', '1.5', 'abc', Number.MAX_SAFE_INTEGER + 1]) {
        assert.equal(managerAccountIdParamsSchema.safeParse({ id }).success, false)
    }
})

test('manager account status accepts only supported account states', () => {
    for (const account_status of ['ACTIVE', 'INACTIVE', 'LOCKED']) {
        assert.equal(managerAccountStatusSchema.safeParse({ account_status }).success, true)
    }
    assert.equal(
        managerAccountStatusSchema.safeParse({ account_status: 'DELETED' }).success,
        false,
    )
    assert.equal(
        managerAccountStatusSchema.safeParse({ account_status: 'ACTIVE', role: 'ADMIN' }).success,
        false,
    )
})
