export const getCurrentVietnamMonth = () => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(new Date())
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]))
  return `${values.year}-${values.month}`
}

export const getCalendarMonthDates = (month) => {
  const match = typeof month === 'string'
    ? month.match(/^(\d{4})-(0[1-9]|1[0-2])$/)
    : null
  if (!match) return null

  const [, yearText, monthText] = match
  const year = Number(yearText)
  const monthNumber = Number(monthText)
  const lastDay = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate()
  return {
    start_date: `${month}-01`,
    end_date: `${month}-${String(lastDay).padStart(2, '0')}`,
  }
}

export const formatReportingMinutes = (minutes) =>
  Number.isSafeInteger(minutes) && minutes >= 0
    ? `${Math.floor(minutes / 60)} giờ ${minutes % 60} phút`
    : '—'

export const isAttendanceHoursSummary = (summary) =>
  Array.isArray(summary?.employees) &&
  summary.employees.every(
    (employee) =>
      Number.isSafeInteger(employee.regular_working_minutes) &&
      employee.regular_working_minutes >= 0 &&
      Number.isSafeInteger(employee.confirmed_overtime_minutes) &&
      employee.confirmed_overtime_minutes >= 0 &&
      Number.isSafeInteger(employee.attendance_record_count) &&
      employee.attendance_record_count >= 0 &&
      Number.isSafeInteger(employee.confirmed_overtime_record_count) &&
      employee.confirmed_overtime_record_count >= 0 &&
      Array.isArray(employee.warnings),
  )

export const isAttendanceHoursAggregate = (summary) =>
  Number.isSafeInteger(summary?.regular_working_minutes) &&
  summary.regular_working_minutes >= 0 &&
  Number.isSafeInteger(summary?.confirmed_overtime_minutes) &&
  summary.confirmed_overtime_minutes >= 0 &&
  Number.isSafeInteger(summary?.attendance_record_count) &&
  summary.attendance_record_count >= 0 &&
  Number.isSafeInteger(summary?.confirmed_overtime_record_count) &&
  summary.confirmed_overtime_record_count >= 0 &&
  Array.isArray(summary.warnings) &&
  summary.warnings.every(
    (warning) =>
      typeof warning?.code === 'string' &&
      typeof warning?.message === 'string',
  )
