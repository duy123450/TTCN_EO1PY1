import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Attendance from './Attendance'

const state = vi.hoisted(() => ({
  overtimeSuggestion: {
    start_time: '2026-11-20T10:00:00.000Z',
    end_time: '2026-11-20T12:00:00.000Z',
  },
  checkedOut: false,
  api: {
    get: vi.fn(),
    post: vi.fn(),
  },
}))

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { user_id: 101, role: 'EMPLOYEE' } }),
}))

vi.mock('../api/axios', () => ({ default: state.api }))

afterEach(cleanup)

beforeEach(() => {
  state.checkedOut = false
  state.overtimeSuggestion = {
    start_time: '2026-11-20T10:00:00.000Z',
    end_time: '2026-11-20T12:00:00.000Z',
  }
  state.api.get.mockReset()
  state.api.post.mockReset()
  state.api.get.mockImplementation(async (path) => {
    if (path === '/attendance') {
      return {
        data: {
          data: [{
            attendance_id: 9,
            employee_id: 12,
            shift_id: 4,
            check_in: '2026-11-20 08:00:00',
            check_out: state.checkedOut ? '2026-11-20 12:00:00' : null,
            working_minutes: state.checkedOut ? 240 : null,
            attendance_status: state.checkedOut ? 'VALID' : 'INCOMPLETE',
          }],
        },
      }
    }
    if (path === '/shifts') return { data: { data: [] } }
    throw new Error(`Unexpected API GET: ${path}`)
  })
  state.api.post.mockImplementation(async (path) => {
    if (path === '/attendance/check-out') {
      state.checkedOut = true
      return {
        data: { overtime_suggestion: state.overtimeSuggestion },
      }
    }
    if (path === '/overtime-requests') {
      return { data: { success: true } }
    }
    throw new Error(`Unexpected API POST: ${path}`)
  })
})

describe('checkout overtime suggestion', () => {
  it('prefills the suggestion and does not submit when dismissed', async () => {
    const { container } = render(<Attendance />)
    fireEvent.click(await screen.findByRole('button', { name: 'Chấm công ra' }))

    expect(
      await screen.findByRole('heading', { name: 'Xem lại thời gian làm thêm đề xuất' }),
    ).toBeTruthy()
    expect(container.querySelector('input[name="start_time"]').value).toBe(
      '2026-11-20T17:00',
    )
    expect(container.querySelector('input[name="end_time"]').value).toBe(
      '2026-11-20T19:00',
    )

    fireEvent.click(screen.getByRole('button', { name: 'Hủy' }))
    await waitFor(() =>
      expect(
        screen.queryByRole('heading', { name: 'Xem lại thời gian làm thêm đề xuất' }),
      ).toBeNull(),
    )
    expect(state.api.post).not.toHaveBeenCalledWith(
      '/overtime-requests',
      expect.anything(),
    )
  })

  it('submits the reviewed suggestion only after employee confirmation', async () => {
    const { container } = render(<Attendance />)
    fireEvent.click(await screen.findByRole('button', { name: 'Chấm công ra' }))
    await screen.findByRole('heading', { name: 'Xem lại thời gian làm thêm đề xuất' })
    fireEvent.change(
      container.querySelector('textarea[name="reason"]'),
      { target: { value: 'Completed closing work' } },
    )
    fireEvent.click(screen.getByRole('button', { name: 'Gửi yêu cầu' }))

    await waitFor(() => {
      expect(state.api.post).toHaveBeenCalledWith('/overtime-requests', {
        start_time: '2026-11-20T17:00',
        end_time: '2026-11-20T19:00',
        reason: 'Completed closing work',
      })
    })
  })

  it('does not open a submission form when checkout found no overtime', async () => {
    state.overtimeSuggestion = null
    render(<Attendance />)
    fireEvent.click(await screen.findByRole('button', { name: 'Chấm công ra' }))

    await waitFor(() =>
      expect(
        screen.queryByRole('heading', { name: 'Xem lại thời gian làm thêm đề xuất' }),
      ).toBeNull(),
    )
    expect(state.api.post).toHaveBeenCalledWith('/attendance/check-out', {})
    expect(state.api.post).not.toHaveBeenCalledWith(
      '/overtime-requests',
      expect.anything(),
    )
  })
})
