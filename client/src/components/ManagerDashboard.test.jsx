import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import api from '../api/axios'
import ManagerDashboard from './ManagerDashboard'

vi.mock('../api/axios', () => ({
  default: { get: vi.fn() },
}))

afterEach(cleanup)

const dashboardData = {
  start_date: '2026-03-01',
  end_date: '2026-03-31',
  personnel: {
    total_employees: 5,
    active_employees: 3,
    on_leave_employees: 1,
    resigned_employees: 1,
  },
  published_shift_count: 7,
}

const attendanceData = {
  period: { start_date: '2026-03-01', end_date: '2026-03-31' },
  regular_working_minutes: 480,
  confirmed_overtime_minutes: 90,
  attendance_record_count: 2,
  confirmed_overtime_record_count: 1,
  warnings: [
    { code: 'OVERTIME_NOT_APPROVED', message: 'Tăng ca chưa được duyệt.' },
  ],
}

beforeEach(() => {
  api.get.mockReset().mockImplementation((path) =>
    Promise.resolve({
      data: {
        success: true,
        data:
          path === '/manager/dashboard'
            ? dashboardData
            : attendanceData,
      },
    }),
  )
})

describe('manager dashboard', () => {
  it('shows overview statistics and refreshes both data sources for a selected month', async () => {
    render(<ManagerDashboard />)

    expect(await screen.findByText('Ca làm đã công bố')).toBeTruthy()
    expect(screen.getByText('Tổng nhân sự').parentElement.textContent).toContain('5')
    expect(screen.getByText('8 giờ 0 phút')).toBeTruthy()
    expect(screen.getByText('1 giờ 30 phút')).toBeTruthy()
    expect(screen.getByText(/Có 1 cảnh báo/)).toBeTruthy()

    fireEvent.change(screen.getByLabelText('Kỳ báo cáo'), {
      target: { value: '2026-03' },
    })

    await waitFor(() => {
      expect(api.get).toHaveBeenCalledWith('/manager/dashboard', {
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
    expect(
      screen.getByRole('heading', { name: 'Trạng thái nhân sự hiện tại' }),
    ).toBeTruthy()
  })

  it('shows an empty state when there is no attendance or published schedule', async () => {
    api.get.mockImplementation((path) =>
      Promise.resolve({
        data: {
          success: true,
          data:
            path === '/manager/dashboard'
              ? { ...dashboardData, published_shift_count: 0 }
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
    render(<ManagerDashboard />)

    expect(
      await screen.findByText(
        'Chưa có dữ liệu lịch làm việc hoặc chấm công trong kỳ đã chọn.',
      ),
    ).toBeTruthy()
    expect(screen.getByText('Chưa có bản ghi chấm công trong kỳ.')).toBeTruthy()
  })

  it('shows an API error state', async () => {
    api.get.mockRejectedValue(new Error('network error'))
    render(<ManagerDashboard />)

    expect((await screen.findByRole('alert')).textContent).toContain(
      'Không thể tải dữ liệu tổng quan.',
    )
  })
})
