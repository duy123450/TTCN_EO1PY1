import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import api from '../api/axios'
import SalaryConfigs from './SalaryConfigs'

vi.mock('../api/axios', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    patch: vi.fn(),
  },
}))

afterEach(cleanup)

const sampleConfig = {
  config_id: 1,
  employee_type: 'PART_TIME',
  hourly_rate: 23000,
  probation_hourly_rate: 20000,
  effective_from: '2099-01-01',
  effective_to: null,
}

beforeEach(() => {
  api.get.mockReset().mockResolvedValue({
    data: { success: true, data: [sampleConfig] },
  })
  api.post.mockReset().mockResolvedValue({
    data: { success: true, data: { ...sampleConfig, config_id: 2 } },
  })
  api.put.mockReset().mockResolvedValue({
    data: { success: true, data: { ...sampleConfig, hourly_rate: 24000 } },
  })
  api.patch.mockReset().mockResolvedValue({
    data: {
      success: true,
      data: { ...sampleConfig, effective_to: '2099-12-31' },
    },
  })
})

const renderPage = () =>
  render(
    <MemoryRouter>
      <SalaryConfigs />
    </MemoryRouter>,
  )

describe('manager salary configuration page', () => {
  it('displays the rates and effective period returned by the API', async () => {
    renderPage()

    expect(await screen.findByRole('heading', { name: 'Lịch sử cấu hình' })).toBeTruthy()
    expect(screen.getAllByText('Bán thời gian')).toHaveLength(2)
    expect(screen.getByText('23.000 ₫/giờ')).toBeTruthy()
    expect(screen.getByText('20.000 ₫/giờ')).toBeTruthy()
    expect(screen.getByText('01/01/2099 – Không thời hạn')).toBeTruthy()
  })

  it('shows loading and empty states', async () => {
    let resolveRequest
    api.get.mockReturnValue(new Promise((resolve) => { resolveRequest = resolve }))
    renderPage()
    expect(await screen.findByRole('status')).toBeTruthy()
    resolveRequest({ data: { data: [] } })
    expect(await screen.findByText('Chưa có cấu hình lương nào.')).toBeTruthy()
  })

  it('submits a new configuration and shows success feedback', async () => {
    renderPage()
    await screen.findByRole('heading', { name: 'Lịch sử cấu hình' })
    fireEvent.change(screen.getByLabelText('Loại nhân viên'), {
      target: { value: 'FULL_TIME' },
    })
    expect(screen.getByLabelText('Lương chính thức (₫/giờ)').value).toBe('25000')
    fireEvent.click(screen.getByRole('button', { name: 'Thêm cấu hình' }))

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith(
        '/salary-configs',
        expect.objectContaining({
          employee_type: 'FULL_TIME',
          hourly_rate: 25000,
          probation_hourly_rate: 20000,
          effective_to: null,
        }),
      )
    })
    expect((await screen.findByRole('status')).textContent).toContain(
      'Đã thêm cấu hình lương mới.',
    )
  })

  it('updates future rates and adjusts effective periods', async () => {
    renderPage()
    await screen.findByRole('heading', { name: 'Lịch sử cấu hình' })

    fireEvent.click(screen.getByRole('button', { name: 'Chỉnh sửa' }))
    fireEvent.change(screen.getByLabelText('Lương chính thức (₫/giờ)'), {
      target: { value: '24000' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Lưu thay đổi' }))
    await waitFor(() => expect(api.put).toHaveBeenCalledWith(
      '/salary-configs/1',
      expect.objectContaining({ hourly_rate: 24000 }),
    ))

    fireEvent.click(screen.getByRole('button', { name: 'Điều chỉnh thời hạn' }))
    fireEvent.change(screen.getByLabelText('Ngày kết thúc PART_TIME'), {
      target: { value: '2099-12-31' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Lưu thời hạn' }))
    await waitFor(() => expect(api.patch).toHaveBeenCalledWith(
      '/salary-configs/1/effective-period',
      { effective_to: '2099-12-31' },
    ))
  })

  it('shows load and save failures', async () => {
    api.get.mockRejectedValueOnce(new Error('network error'))
    renderPage()
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Không thể tải cấu hình lương.',
    )
    expect(await screen.findByText('Chưa thể hiển thị danh sách cấu hình.')).toBeTruthy()
  })

  it('shows an error when saving a configuration fails', async () => {
    api.post.mockRejectedValueOnce(new Error('network error'))
    renderPage()
    await screen.findByRole('heading', { name: 'Lịch sử cấu hình' })
    fireEvent.click(screen.getByRole('button', { name: 'Thêm cấu hình' }))

    expect((await screen.findByRole('alert')).textContent).toContain(
      'Không thể lưu cấu hình lương.',
    )
  })
})
