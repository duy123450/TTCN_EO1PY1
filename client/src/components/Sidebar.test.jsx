import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import Sidebar from './Sidebar'

const state = vi.hoisted(() => ({
  auth: {
    user: { username: 'test-user' },
    logout: vi.fn(),
  },
}))

vi.mock('../context/AuthContext', () => ({
  useAuth: () => state.auth,
}))

afterEach(cleanup)

const renderSidebar = (role, path) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Sidebar role={role} />
    </MemoryRouter>,
  )

describe('role-specific sidebar navigation', () => {
  it('shows only system administration for ADMIN, marks it active, and keeps logout available', () => {
    renderSidebar('ADMIN', '/admin-dashboard')

    const links = screen.getAllByRole('link')
    expect(links).toHaveLength(2)
    expect(links[0].textContent).toContain('Quản trị hệ thống')
    expect(links[0].className).toContain('bg-gold/10')
    expect(screen.queryByRole('link', { name: 'Nhân viên' })).toBeNull()
    expect(screen.queryByText('Lịch làm việc của tôi')).toBeNull()

    fireEvent.click(screen.getAllByRole('button', { name: 'Đăng xuất' })[0])
    expect(state.auth.logout).toHaveBeenCalledOnce()
  })

  it('preserves the existing MANAGER and EMPLOYEE navigation', () => {
    const { unmount } = renderSidebar('MANAGER', '/dashboard')
    expect(screen.getAllByRole('link').map((link) => link.textContent)).toEqual(
      expect.arrayContaining(['Bảng điều khiển', 'Nhân viên', 'Thời gian có thể làm']),
    )
    expect(screen.queryByText('Quản trị hệ thống')).toBeNull()

    unmount()
    renderSidebar('EMPLOYEE', '/my-schedule')
    expect(screen.getAllByRole('link').map((link) => link.textContent)).toEqual(
      expect.arrayContaining(['Lịch làm việc của tôi', 'Thời gian có thể làm', 'Hồ sơ của tôi']),
    )
    expect(screen.queryByRole('link', { name: 'Nhân viên' })).toBeNull()
    expect(screen.queryByText('Quản trị hệ thống')).toBeNull()
  })
})
