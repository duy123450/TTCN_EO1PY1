import { describe, expect, it } from 'vitest'
import {
  getPayrollDisplayText,
  getRoleLabel,
  getStatusLabel,
  getUserFacingApiError,
} from './uiText'

describe('Vietnamese display text', () => {
  it('localizes roles and request statuses without changing their source values', () => {
    expect(getRoleLabel('ADMIN')).toBe('Quản trị viên')
    expect(getStatusLabel('PENDING')).toBe('Chờ duyệt')
  })

  it('translates generated payroll warnings with variable dates', () => {
    expect(getPayrollDisplayText('No revenue record is available for 2026-03.'))
      .toBe('Không có dữ liệu doanh thu cho tháng 2026-03.')
    expect(
      getPayrollDisplayText(
        'An effective rate conflicts with the confirmed probation rate on 2026-03-01.',
      ),
    ).toBe(
      'Mức lương có hiệu lực vào ngày 2026-03-01 không khớp với mức lương thử việc đã xác nhận.',
    )
  })

  it('uses a Vietnamese fallback instead of exposing unknown English API errors', () => {
    const fallback = 'Không thể gửi yêu cầu.'

    expect(
      getUserFacingApiError(
        { response: { data: { message: 'Unexpected server error' } } },
        fallback,
      ),
    ).toBe(fallback)
    expect(
      getUserFacingApiError(
        { response: { data: { message: 'Không tìm thấy nhân viên.' } } },
        fallback,
      ),
    ).toBe('Không tìm thấy nhân viên.')
  })
})
