import mysql from 'mysql2/promise'
import dotenv from 'dotenv'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))

dotenv.config({
    path: join(__dirname, '../.env')
})

export const getSslOptions = (environment = process.env) => {
    const enabled = environment.DB_SSL

    if (enabled !== undefined && enabled !== 'true' && enabled !== 'false') {
        throw new Error('DB_SSL must be set to "true" or "false"')
    }

    if (environment.NODE_ENV === 'production' && enabled !== 'true') {
        throw new Error('DB_SSL must be set to "true" in production')
    }

    if (enabled !== 'true') {
        if (environment.DB_SSL_CA) {
            throw new Error('DB_SSL_CA requires DB_SSL=true')
        }
        return undefined
    }

    const ssl = {
        rejectUnauthorized: true,
        verifyIdentity: true,
        minVersion: 'TLSv1.2'
    }
    if (environment.DB_SSL_CA) {
        ssl.ca = environment.DB_SSL_CA.replace(/\\n/g, '\n')
    }

    return ssl
}

const ssl = getSslOptions()

const pool = mysql.createPool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    ...(ssl ? { ssl } : {}),
    timezone: '+00:00',
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0
})

export default pool
