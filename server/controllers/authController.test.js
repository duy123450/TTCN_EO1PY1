import assert from 'node:assert/strict'
import test from 'node:test'
import jwt from 'jsonwebtoken'
import { getJwtConfig } from '../config/jwt.js'
import {
    addRefreshToken,
    revokeRefreshTokensForUser,
} from '../services/refreshTokenStore.js'
import { refresh } from './authController.js'

test('revoked refresh sessions remain unusable after an account is unlocked', async () => {
    const userId = 73_001
    const jti = 'fr03-unlocked-account-revoked-token'
    const config = getJwtConfig()
    const token = jwt.sign(
        {
            user_id: userId,
            username: 'unlocked-employee',
            role: 'EMPLOYEE',
            token_type: 'refresh',
            jti,
        },
        config.refreshSecret,
        { algorithm: 'HS256', expiresIn: '5m' },
    )
    addRefreshToken({
        jti,
        sessionId: 'fr03-unlocked-account-session',
        userId,
        token,
        expiresAt: Date.now() + 5 * 60 * 1000,
    })
    revokeRefreshTokensForUser(userId)

    const response = {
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
    }

    await refresh(
        { headers: { cookie: `refreshToken=${encodeURIComponent(token)}` } },
        response,
    )

    assert.equal(response.statusCode, 401)
    assert.deepEqual(response.body, {
        success: false,
        message: 'Invalid or expired refresh token',
    })
})
