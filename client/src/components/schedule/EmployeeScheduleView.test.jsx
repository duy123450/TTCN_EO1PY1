import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import EmployeeScheduleView from './EmployeeScheduleView'

afterEach(cleanup)

const day = {
  dayName: 'Thursday',
  date: new Date(2026, 11, 10),
  dateKey: '2026-12-10',
}

const shift = {
  shift_id: 12,
  work_date: '2026-12-10',
  start_time: '09:00:00',
  end_time: '17:00:00',
}

describe('employee shift exchange request form', () => {
  it('creates a full-shift request using the assigned interval', async () => {
    const onRequestExchange = vi.fn().mockResolvedValue(true)
    render(
      <EmployeeScheduleView
        days={[day]}
        shifts={[shift]}
        isPublished
        onRequestExchange={onRequestExchange}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Yêu cầu đổi ca' }))
    expect(screen.getByLabelText('Toàn bộ ca').checked).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Gửi yêu cầu' }))

    await waitFor(() => {
      expect(onRequestExchange).toHaveBeenCalledWith({
        shift_id: 12,
        start_time: '09:00',
        end_time: '17:00',
      })
    })
  })

  it('creates a partial request when the employee selects a subinterval', async () => {
    const onRequestExchange = vi.fn().mockResolvedValue(true)
    render(
      <EmployeeScheduleView
        days={[day]}
        shifts={[shift]}
        isPublished
        onRequestExchange={onRequestExchange}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Yêu cầu đổi ca' }))
    fireEvent.click(screen.getByLabelText('Toàn bộ ca'))
    fireEvent.change(screen.getByLabelText('Bắt đầu'), {
      target: { value: '10:30' },
    })
    fireEvent.change(screen.getByLabelText('Kết thúc'), {
      target: { value: '12:00' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Gửi yêu cầu' }))

    await waitFor(() => {
      expect(onRequestExchange).toHaveBeenCalledWith({
        shift_id: 12,
        start_time: '10:30',
        end_time: '12:00',
      })
    })
  })
})
