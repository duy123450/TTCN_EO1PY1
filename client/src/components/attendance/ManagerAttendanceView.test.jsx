import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import ManagerAttendanceView from './ManagerAttendanceView'

afterEach(cleanup)

const baseProps = {
  attendanceRecords: [
    {
      attendance_id: 8,
      employee_id: 12,
      shift_id: 4,
      check_in: '2026-11-20 08:00:00',
      check_out: '2026-11-20 16:00:00',
      working_minutes: 480,
      attendance_status: 'VALID',
      note: null,
    },
    {
      attendance_id: 9,
      employee_id: 13,
      shift_id: 5,
      check_in: '2026-11-20 09:00:00',
      check_out: null,
      working_minutes: null,
      attendance_status: 'INCOMPLETE',
      note: 'Chưa ghi nhận giờ ra',
    },
  ],
  employees: [
    { employee_id: 12, full_name: 'Nguyễn An' },
    { employee_id: 13, full_name: 'Trần Bình' },
  ],
  shifts: [
    {
      shift_id: 4,
      work_date: '2026-11-20',
      start_time: '08:00:00',
      end_time: '16:00:00',
    },
    {
      shift_id: 5,
      work_date: '2026-11-20',
      start_time: '09:00:00',
      end_time: '17:00:00',
    },
  ],
  loading: false,
  error: '',
  onApplyFilters: vi.fn(),
}

describe('manager attendance view', () => {
  it('shows records across employees and identifies an incomplete session', () => {
    render(<ManagerAttendanceView {...baseProps} />)

    expect(screen.getAllByText('Nguyễn An')).toHaveLength(2)
    expect(screen.getAllByText('Trần Bình')).toHaveLength(2)
    expect(screen.getByText(/Ca #4/)).toBeTruthy()
    expect(screen.getByText('Chưa chấm công ra')).toBeTruthy()
    expect(screen.getByText('Chưa đầy đủ · Chưa ghi nhận giờ ra')).toBeTruthy()
    expect(screen.getByText('2 bản ghi')).toBeTruthy()
  })

  it('applies valid employee and date filters and rejects a reversed range', () => {
    const onApplyFilters = vi.fn()
    render(
      <ManagerAttendanceView
        {...baseProps}
        onApplyFilters={onApplyFilters}
      />,
    )

    fireEvent.change(screen.getByLabelText('Nhân viên'), {
      target: { value: '13' },
    })
    fireEvent.change(screen.getByLabelText('Từ ngày'), {
      target: { value: '2026-11-20' },
    })
    fireEvent.change(screen.getByLabelText('Đến ngày'), {
      target: { value: '2026-11-19' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Áp dụng bộ lọc' }))

    expect(screen.getByRole('alert').textContent).toBe(
      'Ngày bắt đầu không được sau ngày kết thúc.',
    )
    expect(onApplyFilters).not.toHaveBeenCalled()

    fireEvent.change(screen.getByLabelText('Đến ngày'), {
      target: { value: '2026-11-30' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Áp dụng bộ lọc' }))

    expect(onApplyFilters).toHaveBeenCalledWith({
      startDate: '2026-11-20',
      endDate: '2026-11-30',
      employeeId: '13',
    })
  })

  it('renders loading, error, and empty states', () => {
    const { rerender } = render(
      <ManagerAttendanceView {...baseProps} loading />,
    )
    expect(screen.getByText('Đang tải dữ liệu chấm công...')).toBeTruthy()

    rerender(
      <ManagerAttendanceView
        {...baseProps}
        attendanceRecords={[]}
        error='Không thể tải dữ liệu chấm công.'
      />,
    )
    expect(screen.getByRole('alert').textContent).toBe(
      'Không thể tải dữ liệu chấm công.',
    )

    rerender(
      <ManagerAttendanceView {...baseProps} attendanceRecords={[]} />,
    )
    expect(screen.getByText('Không tìm thấy bản ghi chấm công.')).toBeTruthy()
  })
})
