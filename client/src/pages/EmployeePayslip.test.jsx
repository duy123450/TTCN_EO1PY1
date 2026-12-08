import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import api from '../api/axios'
import EmployeePayslip from './EmployeePayslip'

vi.mock('../api/axios', () => ({
  default: {
    get: vi.fn(),
  },
}))

afterEach(cleanup)

const periods = [
  {
    month: '2026-03',
    period_start: '2026-03-01',
    period_end: '2026-03-31',
    payment_status: 'FINALIZED',
    finalized_at: '2026-04-01 10:30:00',
  },
  {
    month: '2026-02',
    period_start: '2026-02-01',
    period_end: '2026-02-28',
    payment_status: 'PAID',
    finalized_at: '2026-03-01 10:30:00',
  },
]

const payslip = {
  employee_name: 'Nguyễn An',
  employee_type: 'PART_TIME',
  period_start: '2026-03-01',
  period_end: '2026-03-31',
  total_working_minutes: 1200,
  total_overtime_minutes: 60,
  gross_salary: 500000,
  total_deductions: 10000,
  net_salary: 490000,
  payment_status: 'FINALIZED',
  finalized_at: '2026-04-01 10:30:00',
  details: [
    {
      item_name: 'Lương giờ thường',
      item_type: 'INCOME',
      amount: 500000,
      description: 'Theo bảng lương đã chốt.',
    },
    {
      item_name: 'Khấu trừ',
      item_type: 'DEDUCTION',
      amount: 10000,
      description: 'Khoản khấu trừ đã ghi nhận.',
    },
  ],
}

beforeEach(() => {
  api.get.mockReset()
})

describe('employee payslip page', () => {
  it('loads the selected finalized payslip and requests only the selected month', async () => {
    api.get
      .mockResolvedValueOnce({ data: { data: { periods } } })
      .mockResolvedValueOnce({ data: { data: { payslip } } })

    render(<EmployeePayslip />)

    expect(await screen.findByText('Phiếu lương tháng 3 năm 2026')).toBeTruthy()
    expect(screen.getByText('Nguyễn An')).toBeTruthy()
    expect(screen.getByText('Lương giờ thường')).toBeTruthy()
    expect(screen.getAllByText('Khấu trừ')).toHaveLength(2)
    expect(screen.getByText('20.00 giờ')).toBeTruthy()
    expect(screen.getAllByText(/10\.000\s*₫/)).toHaveLength(2)
    expect(api.get).toHaveBeenNthCalledWith(1, '/payrolls/me')
    expect(api.get).toHaveBeenNthCalledWith(2, '/payrolls/me', {
      params: { month: '2026-03' },
    })

    api.get.mockResolvedValueOnce({
      data: { data: { payslip: { ...payslip, payment_status: 'PAID' } } },
    })
    fireEvent.change(screen.getByLabelText('Kỳ lương'), {
      target: { value: '2026-02' },
    })

    await waitFor(() => {
      expect(api.get).toHaveBeenNthCalledWith(3, '/payrolls/me', {
        params: { month: '2026-02' },
      })
    })
  })

  it('shows an empty state when the employee has no finalized periods', async () => {
    api.get.mockResolvedValue({ data: { data: { periods: [] } } })
    render(<EmployeePayslip />)

    expect(await screen.findByText('Chưa có phiếu lương đã chốt')).toBeTruthy()
    expect(api.get).toHaveBeenCalledTimes(1)
  })

  it('shows a message when the selected period has no finalized payslip', async () => {
    api.get
      .mockResolvedValueOnce({ data: { data: { periods } } })
      .mockRejectedValueOnce({
        response: {
          status: 404,
          data: { message: 'Không tìm thấy phiếu lương đã chốt cho kỳ này.' },
        },
      })
    render(<EmployeePayslip />)

    expect(
      await screen.findByText('Chưa có phiếu lương đã chốt cho kỳ này.'),
    ).toBeTruthy()
  })

  it('shows API errors instead of fabricating payslip data', async () => {
    api.get.mockRejectedValue({
      response: {
        status: 500,
        data: { message: 'Không thể tải dữ liệu.' },
      },
    })
    render(<EmployeePayslip />)

    expect(await screen.findByRole('alert')).toBeTruthy()
  })
})
