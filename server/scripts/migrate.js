import { readdir, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import pool from '../config/db.js'

const migrationsDirectory = fileURLToPath(
    new URL('../migrations/', import.meta.url),
)
const loopbackHosts = new Set(['localhost', '127.0.0.1', '::1'])

export const validateMigrationTarget = ({
    host,
    database,
    confirmation,
    allowNonLoopback,
}) => {
    if (typeof database !== 'string' || database.length === 0) {
        throw new Error('DB_NAME must be configured before running migrations.')
    }
    if (confirmation !== database) {
        throw new Error(
            'Migration target is not confirmed. Set DB_MIGRATION_CONFIRM_DATABASE to exactly match the configured database.',
        )
    }

    const normalizedHost = String(host ?? '').trim().toLowerCase()
    if (normalizedHost.length === 0) {
        throw new Error('DB_HOST must be configured before running migrations.')
    }
    if (
        !loopbackHosts.has(normalizedHost) &&
        allowNonLoopback !== 'true'
    ) {
        throw new Error(
            'DB_HOST is not a loopback host. Set DB_MIGRATION_ALLOW_NON_LOOPBACK=true to explicitly allow a non-loopback migration target.',
        )
    }
}

const getPoolConnectionConfig = (database) => {
    const connectionConfig = database?.pool?.config?.connectionConfig
    if (!connectionConfig) {
        throw new Error(
            'Cannot verify the migration target from the supplied MySQL pool.',
        )
    }
    return connectionConfig
}

export const splitSqlStatements = (script) => {
    const statements = []
    let delimiter = ';'
    let statement = ''
    let quote = null
    let inBlockComment = false

    for (const line of script.split(/\r?\n/)) {
        const delimiterDirective = line.match(/^\s*DELIMITER\s+(\S+)\s*$/i)
        if (!quote && !inBlockComment && delimiterDirective) {
            delimiter = delimiterDirective[1]
            continue
        }

        for (let index = 0; index < line.length; index += 1) {
            const remaining = line.slice(index)
            if (!quote && !inBlockComment && remaining.startsWith(delimiter)) {
                if (statement.trim()) statements.push(statement.trim())
                statement = ''
                index += delimiter.length - 1
                continue
            }

            const character = line[index]
            const nextCharacter = line[index + 1]

            if (inBlockComment) {
                statement += character
                if (character === '*' && nextCharacter === '/') {
                    statement += nextCharacter
                    index += 1
                    inBlockComment = false
                }
                continue
            }

            if (quote) {
                statement += character
                if (character === '\\' && quote !== '`' && nextCharacter) {
                    statement += nextCharacter
                    index += 1
                } else if (character === quote) {
                    if (nextCharacter === quote) {
                        statement += nextCharacter
                        index += 1
                    } else {
                        quote = null
                    }
                }
                continue
            }

            if (
                (character === '-' &&
                    nextCharacter === '-' &&
                    (line[index + 2] === undefined ||
                        /\s/.test(line[index + 2]))) ||
                character === '#'
            ) {
                statement += line.slice(index)
                break
            }

            if (character === '/' && nextCharacter === '*') {
                statement += '/*'
                index += 1
                inBlockComment = true
                continue
            }

            if (character === "'" || character === '"' || character === '`') {
                quote = character
            }
            statement += character
        }
        statement += '\n'
    }

    if (statement.trim()) statements.push(statement.trim())
    return statements
}

export const runMigrations = async (database = pool) => {
    const connectionConfig = getPoolConnectionConfig(database)
    validateMigrationTarget({
        host: connectionConfig.host,
        database: connectionConfig.database,
        confirmation: process.env.DB_MIGRATION_CONFIRM_DATABASE,
        allowNonLoopback: process.env.DB_MIGRATION_ALLOW_NON_LOOPBACK,
    })

    const connection = await database.getConnection()
    let migrationLockAcquired = false
    try {
        const [lockRows] = await connection.query(
            "SELECT GET_LOCK(CONCAT(DATABASE(), ':schema_migrations'), 30) AS acquired",
        )
        if (Number(lockRows[0]?.acquired) !== 1) {
            throw new Error('Could not acquire the database migration lock.')
        }
        migrationLockAcquired = true

        await connection.query(`
            CREATE TABLE IF NOT EXISTS schema_migrations (
                version VARCHAR(255) NOT NULL,
                applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (version)
            ) ENGINE=InnoDB
        `)

        const files = (await readdir(migrationsDirectory))
            .filter((file) => /^\d{3}_[\w-]+\.sql$/.test(file))
            .sort()

        for (const file of files) {
            const [applied] = await connection.execute(
                'SELECT version FROM schema_migrations WHERE version = ?',
                [file],
            )
            if (applied.length > 0) {
                console.log(`Skipped ${file} (already recorded).`)
                continue
            }

            const sql = await readFile(
                resolve(migrationsDirectory, file),
                'utf8',
            )
            for (const statement of splitSqlStatements(sql)) {
                await connection.query(statement)
            }
            await connection.execute(
                'INSERT INTO schema_migrations (version) VALUES (?)',
                [file],
            )
            console.log(`Applied ${file}.`)
        }
    } finally {
        if (migrationLockAcquired) {
            await connection
                .query(
                    "SELECT RELEASE_LOCK(CONCAT(DATABASE(), ':schema_migrations'))",
                )
                .catch((error) =>
                    console.error('Could not release migration lock:', error),
                )
        }
        connection.release()
    }
}

const invokedPath = process.argv[1]
if (
    invokedPath &&
    pathToFileURL(resolve(invokedPath)).href === import.meta.url
) {
    try {
        await runMigrations()
    } catch (error) {
        console.error('Database migrations failed:', error)
        process.exitCode = 1
    } finally {
        await pool.end()
    }
}
