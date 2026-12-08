import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import api from '../api/axios'
import ManagerPayroll from './ManagerPayroll'

vi.mock('../api/axios', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
  },
}))

afterEach(cleanup)

const draftPayroll = {
  payroll_id: 7,
  employee_id: 42,
  employee_name: 'Nguyễn An',
  employee_type: 'PART_TIME',
  period_start: '2026-03-01',
  period_end: '2026-03-31',
  total_working_minutes: 60,
  total_overtime_minutes: 0,
  gross_salary: 23000,
  total_deductions: 0,
  net_salary: 23000,
  payment_status: 'DRAFT',
  calculation_snapshot: {
    rate_items: [
      {
        config_id: 3,
        rate_type: 'REGULAR',
        hourly_rate: 23000,
        minutes: 60,
        effective_from: '2026-01-01',
        effective_to: null,
      },
    ],
  },
  review_warnings: [
    { code: 'POLICY_REVIEW', message: 'Cần quản lý rà soát chính sách chưa xác nhận.' },
  ],
  details: [
    {
      detail_id: 9,
      item_name: 'Lương giờ thường',
      item_type: 'INCOME',
      amount: 23000,
      description: '60 phút × 23.000 ₫/giờ ÷ 60.',
      source_type: 'CALCULATED',
    },
  ],
}

const draftResponse = (payroll = draftPayroll) => ({
  month: '2026-03',
  period_start: '2026-03-01',
  period_end: '2026-03-31',
  payday: '2026-04-05',
  payment_status: payroll.payment_status,
  payrolls: [payroll],
})

beforeEach(() => {
  api.get.mockReset().mockResolvedValue({ data: { data: null } })
  api.post.mockReset()
  api.put.mockReset()
})

describe('manager payroll page', () => {
  it('labels every supported payroll detail source accurately', async () => {
    api.get.mockResolvedValue({
      data: {
        data: draftResponse({
          ...draftPayroll,
          details: [
            { ...draftPayroll.details[0], detail_id: 9, source_type: 'CALCULATED' },
            { ...draftPayroll.details[0], detail_id: 10, source_type: 'MANAGER_ADJUSTMENT' },
            { ...draftPayroll.details[0], detail_id: 11, source_type: 'LEGACY_UNKNOWN' },
          ],
        }),
      },
    })
    render(<ManagerPayroll />)

    await screen.findByText('Nguyễn An')
    for (const label of ['Đã tính', 'Quản lý nhập', 'Nguồn chưa xác định']) {
      expect(screen.getByText(
        (_, element) =>
          element?.tagName === 'SPAN' &&
          element.classList.contains('text-xs') &&
          element.textContent.includes(label),
      )).toBeTruthy()
    }
  })

  it('shows loading and empty states, then creates a draft from the selected month', async () => {
    let resolveList
    api.get
      .mockReturnValueOnce(new Promise((resolve) => { resolveList = resolve }))
      .mockResolvedValue({ data: { data: null } })
    api.post.mockResolvedValue({ data: { data: draftResponse() } })
    render(<ManagerPayroll />)

    expect(await screen.findByRole('status')).toBeTruthy()
    resolveList({ data: { data: null } })
    expect(await screen.findByText(/Chưa có bảng lương cho/)).toBeTruthy()

    fireEvent.change(screen.getByLabelText('Tháng tính lương'), {
      target: { value: '2026-03' },
    })
    expect(await screen.findByText(/Chưa có bảng lương cho/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Tạo bảng lương nháp' }))

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('/payrolls/drafts', { month: '2026-03' })
    })
    expect(await screen.findByText('Nguyễn An')).toBeTruthy()
    expect(screen.getByText('Lương giờ thường')).toBeTruthy()
    expect(screen.getByText('Cần quản lý rà soát chính sách chưa xác nhận.')).toBeTruthy()
    expect(screen.getByText(
      (_, element) =>
        element?.tagName === 'P' &&
        element.textContent.includes('60') &&
        element.textContent.includes('Không thời hạn'),
    )).toBeTruthy()
  })

  it('saves manager adjustments and requires explicit acknowledgment before finalizing', async () => {
    api.get.mockResolvedValue({ data: { data: draftResponse() } })
    const adjustedPayroll = {
      ...draftPayroll,
      gross_salary: 25000,
      net_salary: 25000,
      details: [
        ...draftPayroll.details,
        {
          detail_id: 10,
          item_name: 'Điều chỉnh đã xác nhận',
          item_type: 'INCOME',
          amount: 2000,
          description: 'Đã được quản lý xác nhận.',
          source_type: 'MANAGER_ADJUSTMENT',
        },
      ],
    }
    api.put.mockResolvedValue({ data: { data: adjustedPayroll } })
    api.post.mockResolvedValue({
      data: { data: draftResponse({ ...adjustedPayroll, payment_status: 'FINALIZED' }) },
    })
    render(<ManagerPayroll />)

    await screen.findByText('Nguyễn An')
    fireEvent.change(screen.getByLabelText('Tháng tính lương'), {
      target: { value: '2026-03' },
    })
    await screen.findByText('Nguyễn An')
    fireEvent.click(screen.getByRole('button', { name: 'Thêm khoản' }))
    fireEvent.change(screen.getByLabelText('Tên khoản'), {
      target: { value: 'Điều chỉnh đã xác nhận' },
    })
    fireEvent.change(screen.getByLabelText('Số tiền (₫)'), {
      target: { value: '2000' },
    })
    fireEvent.change(screen.getByLabelText('Mô tả / căn cứ'), {
      target: { value: 'Đã được quản lý xác nhận.' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Lưu điều chỉnh' }))

    await waitFor(() => {
      expect(api.put).toHaveBeenCalledWith('/payrolls/7/adjustments', {
        adjustments: [{
          item_name: 'Điều chỉnh đã xác nhận',
          item_type: 'INCOME',
          amount: 2000,
          description: 'Đã được quản lý xác nhận.',
        }],
      })
    })
    expect(await screen.findByText('Đã lưu điều chỉnh cho Nguyễn An.')).toBeTruthy()

    const finalizeButton = screen.getByRole('button', { name: 'Xác nhận và chốt bảng lương' })
    expect(finalizeButton.disabled).toBe(true)
    fireEvent.click(screen.getByRole('checkbox'))
    expect(finalizeButton.disabled).toBe(false)
    fireEvent.click(finalizeButton)
    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith('/payrolls/2026-03/finalize', {
        acknowledge_warnings: true,
      })
    })
    expect(await screen.findByText('Đã chốt bảng lương. Lịch sử kỳ lương này không thể chỉnh sửa.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Thêm khoản' })).toBeNull()
  })

  it('shows API loading failures explicitly', async () => {
    api.get.mockRejectedValue(new Error('offline'))
    render(<ManagerPayroll />)

    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(screen.getByText('Chưa thể hiển thị dữ liệu kỳ lương.')).toBeTruthy()
  })
})
