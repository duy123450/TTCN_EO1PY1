import assert from 'node:assert/strict'
import test from 'node:test'
import {
    addRefreshToken,
    inspectRefreshToken,
    revokeRefreshTokensForUser,
    rotateRefreshToken,
} from './refreshTokenStore.js'

const createToken = ({ jti, sessionId, userId, token }) => ({
    jti,
    sessionId,
    userId,
    token,
    expiresAt: Date.now() + 60_000,
})

test('revoking a user revokes rotated and current tokens without affecting other users', () => {
    const userId = 71_001
    const otherUserId = 71_002
    const oldToken = createToken({
        jti: 'fr03-rotated-token',
        sessionId: 'fr03-session',
        userId,
        token: 'fr03-old-token',
    })
    const currentToken = createToken({
        jti: 'fr03-current-token',
        sessionId: 'fr03-session',
        userId,
        token: 'fr03-new-token',
    })
    const otherToken = createToken({
        jti: 'fr03-other-user-token',
        sessionId: 'fr03-other-session',
        userId: otherUserId,
        token: 'fr03-other-user-value',
    })

    addRefreshToken(oldToken)
    assert.equal(
        rotateRefreshToken(
            oldToken.token,
            oldToken.jti,
            userId,
            currentToken,
        ),
        'rotated',
    )
    addRefreshToken(otherToken)

    assert.equal(revokeRefreshTokensForUser(userId), 2)
    assert.equal(
        inspectRefreshToken(oldToken.token, oldToken.jti, userId).status,
        'revoked',
    )
    assert.equal(
        inspectRefreshToken(currentToken.token, currentToken.jti, userId).status,
        'revoked',
    )
    assert.equal(
        inspectRefreshToken(otherToken.token, otherToken.jti, otherUserId).status,
        'active',
    )
})

test('revocation prevents a refresh rotation that completes after locking', () => {
    const userId = 71_003
    const oldToken = createToken({
        jti: 'fr03-racing-old-token',
        sessionId: 'fr03-racing-session',
        userId,
        token: 'fr03-racing-old-value',
    })
    const nextToken = createToken({
        jti: 'fr03-racing-next-token',
        sessionId: 'fr03-racing-session',
        userId,
        token: 'fr03-racing-next-value',
    })

    addRefreshToken(oldToken)
    assert.equal(
        inspectRefreshToken(oldToken.token, oldToken.jti, userId).status,
        'active',
    )

    revokeRefreshTokensForUser(userId)

    assert.equal(
        rotateRefreshToken(
            oldToken.token,
            oldToken.jti,
            userId,
            nextToken,
        ),
        'revoked',
    )
    assert.equal(
        inspectRefreshToken(nextToken.token, nextToken.jti, userId).status,
        'missing',
    )
})
