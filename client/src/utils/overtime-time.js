const LOCAL_DATE_TIME_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})T([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/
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
  const calendarDate = new Date(Date.UTC(year, month - 1, day))
  if (
    year < 1000 ||
    calendarDate.getUTCFullYear() !== year ||
    calendarDate.getUTCMonth() !== month - 1 ||
    calendarDate.getUTCDate() !== day
  ) {
    return null
  }

  return (
    Date.UTC(
      year,
      month - 1,
      day,
      Number(hourText),
      Number(minuteText),
      Number(secondText ?? 0),
    ) - VIETNAM_OFFSET_MILLISECONDS
  )
}

export const toVietnamDateTimeLocal = (value) => {
  if (typeof value !== 'string' || value.trim() === '') return ''
  const raw = value.trim()
  const parseValue =
    /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(?::\d{2})?$/.test(raw)
      ? `${raw.replace(' ', 'T')}Z`
      : raw
  const date = new Date(parseValue)
  if (Number.isNaN(date.getTime())) return ''

  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(date)
      .map((part) => [part.type, part.value]),
  )
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`
}

export const getOvertimeDurationMinutes = (start, end) => {
  const startTime = parseVietnamLocalDateTime(start)
  const endTime = parseVietnamLocalDateTime(end)
  if (startTime == null || endTime == null || endTime <= startTime) return 0
  return Math.floor((endTime - startTime) / 60000)
}
