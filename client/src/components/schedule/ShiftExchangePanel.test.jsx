import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import ShiftExchangePanel from './ShiftExchangePanel'

afterEach(cleanup)

const exchange = {
  switch_id: 21,
  requester_id: 1,
  replacement_id: null,
  work_date: '2026-12-10',
  requested_start_time: '09:00',
  requested_end_time: '17:00',
  replacement_start_time: null,
  replacement_end_time: null,
  status: 'PENDING',
  requester_confirmed: false,
  replacement_confirmed: false,
  is_requester: false,
  is_replacement: false,
  requester_name: 'Lan',
  replacement_name: null,
}

const renderPanel = (requests, props = {}) =>
  render(
    <ShiftExchangePanel
      exchanges={requests}
      loading={false}
      error=''
      actionError=''
      actionPending={false}
      onVolunteer={vi.fn().mockResolvedValue(true)}
      onDecision={vi.fn().mockResolvedValue(true)}
      {...props}
    />,
  )

describe('shift exchange requests panel', () => {
  it('lists another employee request and allows volunteering for a partial interval', async () => {
    const onVolunteer = vi.fn().mockResolvedValue(true)
    renderPanel([exchange], { onVolunteer })

    expect(screen.getByText('Lan')).toBeTruthy()
    expect(screen.getByText(/10 tháng 12, 2026/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Đăng ký nhận thay' }))
    fireEvent.change(screen.getByLabelText('Bắt đầu'), {
      target: { value: '11:00' },
    })
    fireEvent.change(screen.getByLabelText('Kết thúc'), {
      target: { value: '13:00' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Gửi đăng ký' }))

    await waitFor(() => {
      expect(onVolunteer).toHaveBeenCalledWith(21, {
        start_time: '11:00',
        end_time: '13:00',
      })
    })
  })

  it('shows confirmation actions only to a participant in a proposed exchange', () => {
    renderPanel([
      {
        ...exchange,
        replacement_id: 2,
        replacement_start_time: '11:00',
        replacement_end_time: '13:00',
        replacement_name: 'Minh',
        is_requester: true,
      },
    ])

    expect(screen.getByText(/Người nhận thay: Minh/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Xác nhận đổi ca' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Từ chối' })).toBeTruthy()
    expect(
      screen.queryByRole('button', { name: 'Đăng ký nhận thay' }),
    ).toBeNull()
  })
})
