import assert from 'node:assert/strict'
import test from 'node:test'
import jwt from 'jsonwebtoken'
import { getJwtConfig } from '../config/jwt.js'
import {
    addRefreshToken,
    revokeRefreshTokensForUser,
} from '../services/refreshTokenStore.js'
import { logout, refresh } from './authController.js'

const getLogoutCookieOptions = (nodeEnvironment) => {
    const originalNodeEnvironment = process.env.NODE_ENV
    let cookieOptions
    const response = {
        clearCookie(name, options) {
            cookieOptions = options
        },
        json() {
            return this
        },
    }

    try {
        process.env.NODE_ENV = nodeEnvironment
        logout({ headers: {} }, response)
    } finally {
        if (originalNodeEnvironment === undefined) {
            delete process.env.NODE_ENV
        } else {
            process.env.NODE_ENV = originalNodeEnvironment
        }
    }

    return cookieOptions
}

test('refresh cookies support cross-site production frontends', () => {
    assert.deepEqual(getLogoutCookieOptions('production'), {
        httpOnly: true,
        secure: true,
        sameSite: 'none',
        path: '/api/auth',
    })
})

test('refresh cookies remain lax during local development', () => {
    assert.deepEqual(getLogoutCookieOptions('development'), {
        httpOnly: true,
        secure: false,
        sameSite: 'lax',
        path: '/api/auth',
    })
})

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
