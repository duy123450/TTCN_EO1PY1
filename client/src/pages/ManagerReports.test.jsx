import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import api from '../api/axios'
import ManagerReports from './ManagerReports'

vi.mock('../api/axios', () => ({
  default: { get: vi.fn() },
}))

afterEach(cleanup)

const reportData = {
  month: '2026-03',
  start_date: '2026-03-01',
  end_date: '2026-03-31',
  finalized_payroll_count: 2,
  total_gross_salary: 1300000,
  total_deductions: 50000,
  total_net_salary: 1250000,
}

const attendanceData = {
  period: { start_date: '2026-03-01', end_date: '2026-03-31' },
  regular_working_minutes: 480,
  confirmed_overtime_minutes: 90,
  attendance_record_count: 2,
  confirmed_overtime_record_count: 1,
  warnings: [
    { code: 'MISSING_CHECK_OUT', message: 'Chưa có giờ ra.' },
    { code: 'CORRECTION_PENDING', message: 'Chờ xác nhận.' },
  ],
}

beforeEach(() => {
  api.get.mockReset().mockImplementation((path) =>
    Promise.resolve({
      data: {
        success: true,
        data: path === '/manager/reports' ? reportData : attendanceData,
      },
    }),
  )
})

describe('manager reports', () => {
  it('shows working-hours and finalized-payroll totals and refreshes for a selected month', async () => {
    render(<ManagerReports />)

    expect(await screen.findByText('Bảng lương đã chốt')).toBeTruthy()
    expect(screen.getByText('8 giờ 0 phút')).toBeTruthy()
    expect(screen.getByText('1 giờ 30 phút')).toBeTruthy()
    expect(screen.getByText(/1\.250\.000/)).toBeTruthy()
    expect(screen.getByText('Cảnh báo cần rà soát').parentElement.textContent).toContain('2')

    fireEvent.change(screen.getByLabelText('Kỳ báo cáo'), {
      target: { value: '2026-03' },
    })

    await waitFor(() => {
      expect(api.get).toHaveBeenCalledWith('/manager/reports', {
        params: { month: '2026-03' },
      })
      expect(api.get).toHaveBeenCalledWith('/attendance/hours-summary', {
        params: {
          start_date: '2026-03-01',
          end_date: '2026-03-31',
          aggregate: 'true',
        },
      })
    })
  })

  it('shows empty states when the selected month has no attendance or finalized payroll', async () => {
    api.get.mockImplementation((path) =>
      Promise.resolve({
        data: {
          success: true,
          data:
            path === '/manager/reports'
              ? {
                  ...reportData,
                  finalized_payroll_count: 0,
                  total_gross_salary: 0,
                  total_deductions: 0,
                  total_net_salary: 0,
                }
              : {
                  ...attendanceData,
                  regular_working_minutes: 0,
                  confirmed_overtime_minutes: 0,
                  attendance_record_count: 0,
                  confirmed_overtime_record_count: 0,
                  warnings: [],
                },
        },
      }),
    )
    render(<ManagerReports />)

    expect(
      await screen.findByText(
        'Không có bảng lương đã chốt trong kỳ đã chọn.',
      ),
    ).toBeTruthy()
    expect(
      screen.getByText(
        'Không có dữ liệu giờ công hoặc bảng lương đã chốt trong kỳ đã chọn.',
      ),
    ).toBeTruthy()
  })

  it('shows loading and API error states', async () => {
    api.get.mockImplementation(
      () => new Promise(() => {}),
    )
    const { unmount } = render(<ManagerReports />)
    expect((await screen.findByRole('status')).textContent).toContain(
      'Đang tải báo cáo',
    )
    unmount()

    api.get.mockRejectedValue(new Error('network error'))
    render(<ManagerReports />)
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Không thể tải báo cáo.',
    )
  })
})
