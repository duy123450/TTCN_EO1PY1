import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import AdminDashboard from './AdminDashboard'

const state = vi.hoisted(() => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
  },
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}))

const createDeferred = () => {
  let resolve
  const promise = new Promise((resolvePromise) => {
    resolve = resolvePromise
  })
  return { promise, resolve }
}

vi.mock('../api/axios', () => ({ default: state.api }))
vi.mock('react-hot-toast', () => ({ default: state.toast }))

afterEach(cleanup)

beforeEach(() => {
  state.api.get.mockReset()
  state.api.post.mockReset()
  state.api.patch.mockReset()
  state.toast.success.mockReset()
  state.toast.error.mockReset()
  state.api.get.mockResolvedValue({
    data: {
      data: [{
        user_id: 701,
        username: 'store-manager',
        role: 'MANAGER',
        account_status: 'ACTIVE',
      }],
    },
  })
})

describe('admin manager account management', () => {
  it('displays manager accounts and updates account status', async () => {
    state.api.patch.mockResolvedValue({
      data: {
        data: {
          user_id: 701,
          username: 'store-manager',
          role: 'MANAGER',
          account_status: 'LOCKED',
        },
      },
    })

    render(<AdminDashboard />)

    const row = (await screen.findByText('store-manager')).closest('tr')
    expect(within(row).getByText('Quản lý')).toBeTruthy()
    expect(row.children[2].textContent).toBe('Đang hoạt động')

    fireEvent.change(screen.getByRole('combobox', {
      name: 'Trạng thái store-manager',
    }), { target: { value: 'LOCKED' } })

    await waitFor(() => {
      expect(state.api.patch).toHaveBeenCalledWith(
        '/admin/managers/701/account-status',
        { account_status: 'LOCKED' },
      )
      expect(row.children[2].textContent).toBe('Đã khóa')
    })
    expect(state.toast.success).toHaveBeenCalled()
  })

  it('creates a manager with initial credentials and no client-supplied role', async () => {
    state.api.post.mockResolvedValue({
      data: {
        data: {
          user_id: 702,
          username: 'new-manager',
          role: 'MANAGER',
          account_status: 'ACTIVE',
        },
      },
    })
    render(<AdminDashboard />)

    fireEvent.change(screen.getByLabelText('Tên đăng nhập'), {
      target: { value: 'new-manager' },
    })
    fireEvent.change(screen.getByLabelText('Mật khẩu ban đầu'), {
      target: { value: 'initial-password' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Tạo tài khoản' }))

    await waitFor(() => {
      expect(state.api.post).toHaveBeenCalledWith('/admin/managers', {
        username: 'new-manager',
        password: 'initial-password',
      })
      expect(screen.getByText('new-manager')).toBeTruthy()
    })
    expect(state.toast.success).toHaveBeenCalled()
  })

  it('keeps a created account visible when an older list request resolves later', async () => {
    const pendingManagerList = createDeferred()
    state.api.get.mockReturnValue(pendingManagerList.promise)
    state.api.post.mockResolvedValue({
      data: {
        data: {
          user_id: 702,
          username: 'new-manager',
          role: 'MANAGER',
          account_status: 'ACTIVE',
        },
      },
    })
    render(<AdminDashboard />)

    await waitFor(() => expect(state.api.get).toHaveBeenCalledWith('/admin/managers'))
    fireEvent.change(screen.getByLabelText('Tên đăng nhập'), {
      target: { value: 'new-manager' },
    })
    fireEvent.change(screen.getByLabelText('Mật khẩu ban đầu'), {
      target: { value: 'initial-password' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Tạo tài khoản' }))
    expect(await screen.findByText('new-manager')).toBeTruthy()

    await act(async () => {
      pendingManagerList.resolve({ data: { data: [] } })
      await pendingManagerList.promise
    })
    expect(screen.getByText('new-manager')).toBeTruthy()
  })

  it('shows manager-list and account-creation errors', async () => {
    state.api.get.mockRejectedValueOnce({
      response: { data: { message: 'Không thể tải dữ liệu.' } },
    })
    state.api.post.mockRejectedValue({
      response: { data: { message: 'Tên đăng nhập đã tồn tại.' } },
    })
    render(<AdminDashboard />)

    expect(await screen.findByText(/Không thể tải danh sách quản lý/)).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Tên đăng nhập'), {
      target: { value: 'duplicate' },
    })
    fireEvent.change(screen.getByLabelText('Mật khẩu ban đầu'), {
      target: { value: 'initial-password' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Tạo tài khoản' }))

    expect(await screen.findByText('Tên đăng nhập đã tồn tại.')).toBeTruthy()
    expect(state.toast.error).toHaveBeenCalled()
  })
})
