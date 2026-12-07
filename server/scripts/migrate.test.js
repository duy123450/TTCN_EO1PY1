import assert from 'node:assert/strict'
import test from 'node:test'
import {
    runMigrations,
    splitSqlStatements,
    validateMigrationTarget,
} from './migrate.js'

const localTarget = {
    host: 'localhost',
    database: 'crane_tea_hrm',
    confirmation: 'crane_tea_hrm',
}

const createDatabase = (target, getConnection) => ({
    pool: {
        config: {
            connectionConfig: {
                host: target.host,
                database: target.database,
            },
        },
    },
    getConnection,
})

const withEnvironment = async (values, callback) => {
    const previousValues = Object.fromEntries(
        Object.keys(values).map((name) => [name, process.env[name]]),
    )
    for (const [name, value] of Object.entries(values)) {
        if (value == null) {
            delete process.env[name]
        } else {
            process.env[name] = value
        }
    }

    try {
        await callback()
    } finally {
        for (const [name, value] of Object.entries(previousValues)) {
            if (value === undefined) {
                delete process.env[name]
            } else {
                process.env[name] = value
            }
        }
    }
}

test('requires a database confirmation that exactly matches DB_NAME', () => {
    assert.throws(
        () =>
            validateMigrationTarget({
                ...localTarget,
                confirmation: undefined,
            }),
        /DB_MIGRATION_CONFIRM_DATABASE/,
    )
    assert.throws(
        () =>
            validateMigrationTarget({
                ...localTarget,
                confirmation: 'another_database',
            }),
        /exactly match the configured database/,
    )
    assert.doesNotThrow(() => validateMigrationTarget(localTarget))
})

test('accepts each supported loopback host with exact database confirmation', () => {
    for (const host of ['localhost', '127.0.0.1', '::1']) {
        assert.doesNotThrow(() =>
            validateMigrationTarget({ ...localTarget, host }),
        )
    }
})

test('requires explicit opt-in for a non-loopback database host', () => {
    const remoteTarget = { ...localTarget, host: 'db.example.com' }

    assert.throws(
        () => validateMigrationTarget(remoteTarget),
        /DB_MIGRATION_ALLOW_NON_LOOPBACK=true/,
    )
    assert.throws(
        () =>
            validateMigrationTarget({
                ...remoteTarget,
                allowNonLoopback: 'yes',
            }),
        /DB_MIGRATION_ALLOW_NON_LOOPBACK=true/,
    )
    assert.doesNotThrow(() =>
        validateMigrationTarget({
            ...remoteTarget,
            allowNonLoopback: 'true',
        }),
    )
})

test('validates the target before acquiring a connection or executing SQL', async () => {
    let connectionRequested = false
    const database = createDatabase(localTarget, async () => {
        connectionRequested = true
        throw new Error('The guard ran too late.')
    })

    await withEnvironment(
        {
            DB_HOST: localTarget.host,
            DB_NAME: localTarget.database,
            DB_MIGRATION_CONFIRM_DATABASE: null,
            DB_MIGRATION_ALLOW_NON_LOOPBACK: null,
        },
        async () => {
            await assert.rejects(
                runMigrations(database),
                /DB_MIGRATION_CONFIRM_DATABASE/,
            )
            assert.equal(connectionRequested, false)
        },
    )
})

test(
    'rejects a pool target that differs from DB_NAME before connecting',
    async () => {
        let connectionRequested = false
        const database = createDatabase(
            { host: 'localhost', database: 'different_database' },
            async () => {
                connectionRequested = true
                throw new Error('The guard ran too late.')
            },
        )

        await withEnvironment(
            {
                DB_HOST: localTarget.host,
                DB_NAME: localTarget.database,
                DB_MIGRATION_CONFIRM_DATABASE: localTarget.database,
                DB_MIGRATION_ALLOW_NON_LOOPBACK: null,
            },
            async () => {
                await assert.rejects(
                    runMigrations(database),
                    /exactly match the configured database/,
                )
                assert.equal(connectionRequested, false)
            },
        )
    },
)

test('splits regular statements without breaking quoted semicolons', () => {
    const statements = splitSqlStatements(
        "INSERT INTO notes (body) VALUES ('keep; this; intact');\nSELECT 1;",
    )

    assert.deepEqual(statements, [
        "INSERT INTO notes (body) VALUES ('keep; this; intact')",
        'SELECT 1',
    ])
})

test('honors custom delimiters for procedures and triggers', () => {
    const statements = splitSqlStatements(`
        DELIMITER $$
        CREATE PROCEDURE example()
        BEGIN
            SELECT 'inside; procedure';
        END$$
        CALL example()$$
        DELIMITER ;
        SELECT 2;
    `)

    assert.equal(statements.length, 3)
    assert.match(statements[0], /BEGIN[\s\S]*SELECT 'inside; procedure';[\s\S]*END$/)
    assert.equal(statements[1], 'CALL example()')
    assert.equal(statements[2], 'SELECT 2')
})
