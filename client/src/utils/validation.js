export const normalizeUsername = (value) => {
  if (typeof value !== 'string') {
    return ''
  }

  return value.trim()
}

export const normalizeText = (value) => {
  if (typeof value !== 'string') {
    return ''
  }

  return value.trim()
}

export const validateLoginInput = ({ username, password }) => {
  const normalizedUsername = normalizeUsername(username)

  if (!normalizedUsername) {
    return 'Vui lòng nhập tên đăng nhập.'
  }

  if (normalizedUsername.length > 50) {
    return 'Tên đăng nhập không được vượt quá 50 ký tự.'
  }

  if (typeof password !== 'string' || password.length === 0) {
    return 'Vui lòng nhập mật khẩu.'
  }

  return ''
}

export const validateName = (value, fieldName = 'Họ và tên') => {
  const normalized = normalizeText(value)

  if (!normalized) {
    return `Vui lòng nhập ${fieldName.toLowerCase()}.`
  }

  if (normalized.length > 100) {
    return `${fieldName} không được vượt quá 100 ký tự.`
  }

  return ''
}

export const validatePhone = (value) => {
  const normalized = normalizeText(value)

  if (!normalized) {
    return 'Vui lòng nhập số điện thoại.'
  }

  if (!/^(?:\+[0-9]{8,14}|[0-9]{8,15})$/.test(normalized)) {
    return 'Số điện thoại không hợp lệ.'
  }

  return ''
}

export const validateDate = (value, fieldName = 'Ngày') => {
  const normalized = normalizeText(value)

  if (!normalized) {
    return `Vui lòng nhập ${fieldName.toLowerCase()}.`
  }

  const date = new Date(normalized)
  if (Number.isNaN(date.getTime())) {
    return `${fieldName} không hợp lệ.`
  }

  const dateParts = normalized.match(/^(\d{4})-(\d{2})-(\d{2})(?:$|T)/)
  if (dateParts) {
    const [, year, month, day] = dateParts
    const calendarDate = new Date(0)
    calendarDate.setUTCFullYear(Number(year), Number(month) - 1, Number(day))

    if (
      calendarDate.getUTCFullYear() !== Number(year) ||
      calendarDate.getUTCMonth() + 1 !== Number(month) ||
      calendarDate.getUTCDate() !== Number(day)
    ) {
      return `${fieldName} không hợp lệ.`
    }
  }

  return ''
}

export const validateEnum = (value, allowedValues, fieldName = 'Lựa chọn') => {
  if (!allowedValues.includes(value)) {
    return `${fieldName} không hợp lệ.`
  }

  return ''
}
