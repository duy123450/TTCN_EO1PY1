import assert from 'node:assert/strict'
import test from 'node:test'
import {
    managerAccountCreateSchema,
    managerAccountIdParamsSchema,
    managerAccountStatusUpdateSchema,
} from './managerAccountSchema.js'

test('manager account creation validates credentials and rejects arbitrary roles', () => {
    assert.equal(
        managerAccountCreateSchema.safeParse({
            username: ' store-manager ',
            password: 'initial-password',
        }).success,
        true,
    )
    assert.equal(
        managerAccountCreateSchema.safeParse({
            username: '   ',
            password: 'initial-password',
        }).success,
        false,
    )
    assert.equal(
        managerAccountCreateSchema.safeParse({
            username: 'store-manager',
            password: '',
        }).success,
        false,
    )
    assert.equal(
        managerAccountCreateSchema.safeParse({
            username: 'store-manager',
            password: 'initial-password',
            role: 'ADMIN',
        }).success,
        false,
    )
})

test('manager account status and user ID schemas accept only supported values', () => {
    for (const account_status of ['ACTIVE', 'INACTIVE', 'LOCKED']) {
        assert.equal(
            managerAccountStatusUpdateSchema.safeParse({ account_status }).success,
            true,
        )
    }

    assert.equal(
        managerAccountStatusUpdateSchema.safeParse({
            account_status: 'ADMIN',
        }).success,
        false,
    )
    assert.equal(
        managerAccountStatusUpdateSchema.safeParse({
            account_status: 'LOCKED',
            role: 'ADMIN',
        }).success,
        false,
    )
    assert.equal(managerAccountIdParamsSchema.safeParse({ id: '17' }).success, true)
    assert.equal(managerAccountIdParamsSchema.safeParse({ id: 'nope' }).success, false)
})
