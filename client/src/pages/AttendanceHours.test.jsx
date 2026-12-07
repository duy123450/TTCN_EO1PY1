import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import api from '../api/axios'
import AttendanceHours from './AttendanceHours'
import { getPayrollPeriod } from '../utils/payroll-calculations'
import { payrollPreviewConfig } from '../assets/payroll-preview-data'

vi.mock('../api/axios', () => ({
  default: { get: vi.fn() },
}))

afterEach(cleanup)

beforeEach(() => {
  api.get.mockReset().mockResolvedValue({
    data: {
      success: true,
      data: {
        period: { start_date: '2026-03-01', end_date: '2026-03-31' },
        employees: [
          {
            employee_id: 1,
            full_name: 'Nguyễn An',
            regular_working_minutes: 480,
            confirmed_overtime_minutes: 90,
            attendance_record_count: 2,
            warnings: [
              {
                code: 'MISSING_CHECK_OUT',
                message: 'Thiếu giờ ra; bản ghi này chưa được tính vào tổng giờ công.',
                attendance_id: 11,
              },
            ],
          },
          {
            employee_id: 2,
            full_name: 'Trần Bình',
            regular_working_minutes: 0,
            confirmed_overtime_minutes: 0,
            attendance_record_count: 0,
            warnings: [],
          },
        ],
      },
    },
  })
})

const renderPage = () =>
  render(
    <MemoryRouter>
      <AttendanceHours />
    </MemoryRouter>,
  )

describe('manager attendance hours summary', () => {
  it('shows per-employee hours separately, zeroes for employees without records, and review warnings', async () => {
    renderPage()

    expect(
      await screen.findByRole('heading', { name: 'Giờ công theo nhân viên' }),
    ).toBeTruthy()
    expect(screen.getByText('Nguyễn An')).toBeTruthy()
    expect(screen.getByText('Trần Bình')).toBeTruthy()
    expect(screen.getAllByText('8 giờ 0 phút')).toHaveLength(2)
    expect(screen.getAllByText('1 giờ 30 phút')).toHaveLength(2)
    expect(screen.getAllByText('0 giờ 0 phút')).toHaveLength(2)
    expect(screen.getByText(/Thiếu giờ ra/)).toBeTruthy()
    expect(
      screen.getByRole('link', { name: 'Xem chấm công của Nguyễn An' }),
    ).toBeTruthy()
    expect(screen.getByLabelText('Tháng tổng hợp').getAttribute('type')).toBe(
      'month',
    )
  })

  it('requests the selected month using the payroll period boundaries', async () => {
    renderPage()
    await screen.findByRole('heading', { name: 'Giờ công theo nhân viên' })

    fireEvent.change(screen.getByLabelText('Tháng tổng hợp'), {
      target: { value: '2026-04' },
    })

    const period = getPayrollPeriod('2026-04', payrollPreviewConfig)
    await waitFor(() => {
      expect(api.get).toHaveBeenLastCalledWith('/attendance/hours-summary', {
        params: {
          start_date: period.startDate,
          end_date: period.endDate,
        },
      })
    })
  })

  it('shows a clear error state when the summary cannot be loaded', async () => {
    api.get.mockRejectedValueOnce(new Error('network error'))
    renderPage()

    expect(
      (await screen.findByRole('alert')).textContent,
    ).toContain('Không thể tải dữ liệu tổng hợp giờ công.')
    expect(
      screen.getByText('Chưa thể hiển thị dữ liệu cho kỳ này.'),
    ).toBeTruthy()
  })

  it('shows loading and empty states before and after an empty result', async () => {
    let resolveRequest
    api.get.mockReturnValue(
      new Promise((resolve) => {
        resolveRequest = resolve
      }),
    )
    renderPage()

    expect((await screen.findByRole('status')).textContent).toContain(
      'Đang tải dữ liệu tổng hợp',
    )
    resolveRequest({
      data: {
        data: {
          employees: [],
        },
      },
    })

    expect(
      await screen.findByText('Không có hồ sơ nhân viên trong hệ thống.'),
    ).toBeTruthy()
  })
})
