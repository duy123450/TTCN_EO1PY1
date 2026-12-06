const LOCAL_DATE_TIME_PATTERN =
    /^(\d{4})-(\d{2})-(\d{2})T([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/
const MYSQL_MIN_TIMESTAMP = Date.UTC(1000, 0, 1)
const MYSQL_MAX_TIMESTAMP = Date.UTC(10000, 0, 1) - 1000
const VIETNAM_OFFSET_MILLISECONDS = 7 * 60 * 60 * 1000

export const parseVietnamLocalDateTime = (value) => {
    if (typeof value !== 'string') return null
    const match = value.match(LOCAL_DATE_TIME_PATTERN)
    if (!match) return null

    const [, yearText, monthText, dayText, hourText, minuteText, secondText] =
        match
    const year = Number(yearText)
    const month = Number(monthText)
    const day = Number(dayText)
    const hour = Number(hourText)
    const minute = Number(minuteText)
    const second = Number(secondText ?? 0)
    const calendarDate = new Date(Date.UTC(year, month - 1, day))

    if (
        year < 1000 ||
        calendarDate.getUTCFullYear() !== year ||
        calendarDate.getUTCMonth() !== month - 1 ||
        calendarDate.getUTCDate() !== day
    ) {
        return null
    }

    const timestamp =
        Date.UTC(year, month - 1, day, hour, minute, second) -
        VIETNAM_OFFSET_MILLISECONDS
    if (timestamp < MYSQL_MIN_TIMESTAMP || timestamp > MYSQL_MAX_TIMESTAMP) {
        return null
    }
    return new Date(timestamp)
}

export const parseUtcDateTime = (value) => {
    if (value instanceof Date) {
        return Number.isNaN(value.getTime()) ? null : value
    }
    if (typeof value !== 'string') return null
    const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value)
        ? `${value.replace(' ', 'T')}Z`
        : value
    const timestamp = Date.parse(normalized)
    return Number.isFinite(timestamp) ? new Date(timestamp) : null
}

export const toUtcMysqlDateTime = (value) => {
    const date = value instanceof Date ? value : new Date(value)
    if (Number.isNaN(date.getTime())) return null
    return date.toISOString().slice(0, 19).replace('T', ' ')
}

export const toUtcIsoDateTime = (value) => {
    const date = value instanceof Date ? value : new Date(value)
    return Number.isNaN(date.getTime()) ? null : date.toISOString()
}

export const toVietnamLocalMysqlDateTime = (value) => {
    const date = value instanceof Date ? value : new Date(value)
    if (Number.isNaN(date.getTime())) return null
    return new Date(date.getTime() + VIETNAM_OFFSET_MILLISECONDS)
        .toISOString()
        .slice(0, 19)
        .replace('T', ' ')
}
