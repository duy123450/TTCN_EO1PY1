import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import App from './App'
import { AuthProvider } from './context/AuthContext'

const state = vi.hoisted(() => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
  },
  refreshUser: null,
}))

vi.mock('./api/axios', () => ({ default: state.api }))

afterEach(cleanup)

beforeEach(() => {
  state.refreshUser = null
  state.api.get.mockReset().mockResolvedValue({ data: { data: [] } })
  state.api.post.mockReset().mockImplementation((path) => {
    if (path === '/auth/refresh') {
      if (!state.refreshUser) {
        return Promise.reject(new Error('No active session'))
      }

      return Promise.resolve({
        data: {
          data: {
            accessToken: 'restored-token',
            user: state.refreshUser,
          },
        },
      })
    }

    if (path === '/auth/login') {
      return Promise.resolve({
        data: {
          data: {
            accessToken: 'admin-token',
            user: { username: 'admin-user', role: 'ADMIN' },
          },
        },
      })
    }

    return Promise.resolve({ data: { data: null } })
  })
})

const renderApp = (initialPath) =>
  render(
    <MemoryRouter initialEntries={[initialPath]}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>,
  )

describe('ADMIN application layout', () => {
  it('shows the ADMIN sidebar after login and keeps operational routes restricted', async () => {
    const { unmount } = renderApp('/login/admin')

    await screen.findByText('Cổng Quản trị viên')
    fireEvent.change(screen.getByPlaceholderText('Nhập tên đăng nhập'), {
      target: { value: 'admin-user' },
    })
    fireEvent.change(screen.getByPlaceholderText('••••••••'), {
      target: { value: 'admin-password' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Đăng nhập' }))

    const adminLinks = await screen.findAllByRole('link', {
      name: /Quản trị hệ thống/,
    })
    expect(
      await screen.findByRole('heading', { name: 'Quản trị hệ thống' }),
    ).toBeTruthy()
    expect(adminLinks[0].className).toContain('bg-gold/10')
    expect(screen.queryByRole('link', { name: 'Nhân viên' })).toBeNull()
    expect(screen.queryByRole('link', { name: 'Chấm công' })).toBeNull()
    expect(screen.queryByLabelText('Xem trước với vai trò')).toBeNull()

    unmount()
    state.refreshUser = { username: 'admin-user', role: 'ADMIN' }
    renderApp('/employees')

    await waitFor(() => {
      expect(
        screen.getAllByRole('link', { name: /Quản trị hệ thống/ }).length,
      ).toBeGreaterThan(0)
    })
    expect(screen.queryByRole('heading', { name: 'Nhân viên' })).toBeNull()
  })

  it('allows managers to open UC-15 and redirects employees away from it', async () => {
    state.refreshUser = {
      user_id: 102,
      username: 'manager-user',
      role: 'MANAGER',
    }
    state.api.get.mockImplementation((path) => {
      if (path === '/attendance/hours-summary') {
        return Promise.resolve({
          data: {
            data: {
              employees: [],
            },
          },
        })
      }
      return Promise.resolve({ data: { data: [] } })
    })
    const managerApp = renderApp('/attendance-hours')

    expect(
      await screen.findByRole('heading', { name: 'Tổng hợp giờ công' }),
    ).toBeTruthy()
    expect(
      screen.getAllByRole('link', { name: 'Tổng hợp giờ công' })[0].className,
    ).toContain('bg-gold/10')
    managerApp.unmount()

    state.api.get.mockClear()
    state.refreshUser = {
      user_id: 103,
      username: 'employee-user',
      role: 'EMPLOYEE',
    }
    renderApp('/attendance-hours')

    await screen.findAllByRole('link', { name: 'Lịch làm việc của tôi' })
    expect(state.api.get).not.toHaveBeenCalledWith(
      '/attendance/hours-summary',
      expect.anything(),
    )
    expect(
      screen.queryByRole('heading', { name: 'Tổng hợp giờ công' }),
    ).toBeNull()
  })

  it('allows only managers to open UC-16 salary configuration', async () => {
    state.refreshUser = {
      user_id: 104,
      username: 'manager-user',
      role: 'MANAGER',
    }
    state.api.get.mockImplementation((path) => {
      if (path === '/salary-configs') {
        return Promise.resolve({ data: { success: true, data: [] } })
      }
      return Promise.resolve({ data: { data: [] } })
    })
    const managerApp = renderApp('/salary-configs')

    expect(
      await screen.findByRole('heading', { name: 'Cấu hình lương' }),
    ).toBeTruthy()
    expect(state.api.get).toHaveBeenCalledWith('/salary-configs')
    managerApp.unmount()

    state.api.get.mockClear()
    state.refreshUser = {
      user_id: 105,
      username: 'employee-user',
      role: 'EMPLOYEE',
    }
    renderApp('/salary-configs')

    await screen.findAllByRole('link', { name: 'Lịch làm việc của tôi' })
    expect(state.api.get).not.toHaveBeenCalledWith('/salary-configs')
    expect(screen.queryByRole('heading', { name: 'Cấu hình lương' })).toBeNull()
  })

  it('allows managers to open UC-20 reports and redirects employees away', async () => {
    state.refreshUser = {
      user_id: 106,
      username: 'manager-user',
      role: 'MANAGER',
    }
    state.api.get.mockImplementation((path) => {
      if (path === '/manager/reports') {
        return Promise.resolve({
          data: {
            data: {
              finalized_payroll_count: 0,
              total_gross_salary: 0,
              total_deductions: 0,
              total_net_salary: 0,
            },
          },
        })
      }
      if (path === '/attendance/hours-summary') {
        return Promise.resolve({
          data: {
            data: {
              period: { start_date: '2026-03-01', end_date: '2026-03-31' },
              regular_working_minutes: 0,
              confirmed_overtime_minutes: 0,
              attendance_record_count: 0,
              confirmed_overtime_record_count: 0,
              warnings: [],
            },
          },
        })
      }
      return Promise.resolve({ data: { data: [] } })
    })
    const managerApp = renderApp('/reports')

    expect(
      await screen.findByRole('heading', { name: 'Báo cáo quản lý' }),
    ).toBeTruthy()
    expect(
      screen.getAllByRole('link', { name: 'Báo cáo' })[0].className,
    ).toContain('bg-gold/10')
    managerApp.unmount()

    state.api.get.mockClear()
    state.refreshUser = {
      user_id: 107,
      username: 'employee-user',
      role: 'EMPLOYEE',
    }
    renderApp('/reports')

    await screen.findAllByRole('link', { name: 'Lịch làm việc của tôi' })
    expect(screen.queryByRole('heading', { name: 'Báo cáo quản lý' })).toBeNull()
    expect(state.api.get).not.toHaveBeenCalledWith(
      '/manager/reports',
      expect.anything(),
    )
  })
})
