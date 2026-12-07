import { useCallback, useEffect, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import api from '../api/axios'
import { getRoleLabel, getUserFacingApiError } from '../utils/uiText'

const accountStatuses = [
  { value: 'ACTIVE', label: 'Đang hoạt động' },
  { value: 'INACTIVE', label: 'Ngừng hoạt động' },
  { value: 'LOCKED', label: 'Đã khóa' },
]

const getErrorMessage = (error, fallback) =>
  getUserFacingApiError(error, fallback)

const AdminDashboard = () => {
  const [managers, setManagers] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState('')
  const [updatingManagerId, setUpdatingManagerId] = useState(null)
  const [statusError, setStatusError] = useState('')
  const mountedRef = useRef(false)
  const managerListRequestSequence = useRef(0)
  const createInProgressRef = useRef(false)
  const statusInProgressRef = useRef(false)

  const loadManagers = useCallback(async () => {
    if (!mountedRef.current) return
    const requestSequence = ++managerListRequestSequence.current
    setLoading(true)
    setLoadError('')
    try {
      const response = await api.get('/admin/managers')
      if (
        !mountedRef.current ||
        requestSequence !== managerListRequestSequence.current
      ) return
      if (!Array.isArray(response?.data?.data)) {
        throw new Error('Dữ liệu tài khoản quản lý không hợp lệ.')
      }
      setManagers(response.data.data)
    } catch (error) {
      if (
        !mountedRef.current ||
        requestSequence !== managerListRequestSequence.current
      ) return
      setLoadError(getErrorMessage(error, 'Không thể tải danh sách quản lý.'))
    } finally {
      if (
        mountedRef.current &&
        requestSequence === managerListRequestSequence.current
      ) {
        setLoading(false)
      }
    }
  }, [])

  useEffect(() => {
    mountedRef.current = true
    Promise.resolve().then(loadManagers)
    return () => {
      mountedRef.current = false
    }
  }, [loadManagers])

  const handleCreateManager = async (event) => {
    event.preventDefault()
    if (createInProgressRef.current) return

    createInProgressRef.current = true
    setCreating(true)
    setCreateError('')
    try {
      const response = await api.post('/admin/managers', {
        username: username.trim(),
        password,
      })
      const createdManager = response?.data?.data
      if (
        !createdManager ||
        createdManager.role !== 'MANAGER' ||
        createdManager.account_status !== 'ACTIVE'
      ) {
        throw new Error('Phản hồi tạo tài khoản quản lý không hợp lệ.')
      }

      managerListRequestSequence.current += 1
      setLoading(false)
      setLoadError('')
      setManagers((currentManagers) => [
        ...currentManagers.filter(
          (manager) => manager.user_id !== createdManager.user_id,
        ),
        createdManager,
      ])
      setUsername('')
      setPassword('')
      toast.success('Đã tạo tài khoản quản lý.')
    } catch (error) {
      const message = getErrorMessage(error, 'Không thể tạo tài khoản quản lý.')
      setCreateError(message)
      toast.error(message)
    } finally {
      createInProgressRef.current = false
      setCreating(false)
    }
  }

  const handleStatusChange = async (manager, nextStatus) => {
    if (statusInProgressRef.current || nextStatus === manager.account_status) {
      return
    }

    statusInProgressRef.current = true
    setUpdatingManagerId(manager.user_id)
    setStatusError('')
    try {
      const response = await api.patch(
        `/admin/managers/${manager.user_id}/account-status`,
        { account_status: nextStatus },
      )
      const updatedManager = response?.data?.data
      if (
        updatedManager?.user_id !== manager.user_id ||
        updatedManager?.account_status !== nextStatus
      ) {
        throw new Error('Phản hồi cập nhật trạng thái không hợp lệ.')
      }

      managerListRequestSequence.current += 1
      setLoading(false)
      setLoadError('')
      setManagers((currentManagers) =>
        currentManagers.map((currentManager) =>
          currentManager.user_id === updatedManager.user_id
            ? updatedManager
            : currentManager,
        ),
      )
      toast.success('Đã cập nhật trạng thái tài khoản.')
    } catch (error) {
      const message = getErrorMessage(
        error,
        'Không thể cập nhật trạng thái tài khoản.',
      )
      setStatusError(message)
      toast.error(message)
    } finally {
      statusInProgressRef.current = false
      setUpdatingManagerId(null)
    }
  }

  return (
    <div className='min-h-screen bg-background p-6 sm:p-10'>
      <div className='max-w-6xl mx-auto'>
        <div className='mb-8'>
          <p className='text-sm font-medium text-brand mb-2'>
            CRANE TEA · QUẢN TRỊ HỆ THỐNG
          </p>
          <h1 className='text-3xl font-semibold text-text-primary'>
            Quản trị hệ thống
          </h1>
          <p className='mt-2 text-text-secondary'>
            Quản lý tài khoản quản lý cửa hàng và quyền truy cập hệ thống.
          </p>
        </div>

        <section className='bg-surface border border-border rounded-xl p-6 mb-6'>
          <h2 className='text-lg font-semibold text-text-primary'>
            Tạo tài khoản quản lý
          </h2>
          <p className='mt-1 mb-5 text-sm text-text-secondary'>
            Tài khoản mới luôn được cấp vai trò MANAGER.
          </p>
          <form
            className='grid grid-cols-1 sm:grid-cols-2 gap-4'
            onSubmit={handleCreateManager}
          >
            <div>
              <label className='block mb-2 text-sm' htmlFor='manager-username'>
                Tên đăng nhập
              </label>
              <input
                id='manager-username'
                name='username'
                autoComplete='username'
                maxLength={50}
                required
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                className='w-full'
              />
            </div>
            <div>
              <label className='block mb-2 text-sm' htmlFor='manager-password'>
                Mật khẩu ban đầu
              </label>
              <input
                id='manager-password'
                name='password'
                type='password'
                autoComplete='new-password'
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className='w-full'
              />
            </div>
            {createError && (
              <p role='alert' className='sm:col-span-2 text-sm text-rose-700'>
                {createError}
              </p>
            )}
            <div className='sm:col-span-2'>
              <button
                type='submit'
                disabled={creating}
                className='btn-primary'
              >
                {creating ? 'Đang tạo...' : 'Tạo tài khoản'}
              </button>
            </div>
          </form>
        </section>

        <section className='bg-surface border border-border rounded-xl p-6'>
          <div className='flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-5'>
            <div>
              <h2 className='text-lg font-semibold text-text-primary'>
                Danh sách tài khoản quản lý
              </h2>
              <p className='mt-1 text-sm text-text-secondary'>
                Xem và cập nhật trạng thái truy cập của từng tài khoản.
              </p>
            </div>
            <button
              type='button'
              className='btn-secondary'
              onClick={loadManagers}
              disabled={loading}
            >
              {loading ? 'Đang tải...' : 'Tải lại danh sách'}
            </button>
          </div>

          {statusError && (
            <p role='alert' className='mb-4 text-sm text-rose-700'>
              {statusError}
            </p>
          )}
          {loading ? (
            <p role='status' className='py-8 text-center text-text-secondary'>
              Đang tải danh sách quản lý...
            </p>
          ) : loadError ? (
            <div role='alert' className='py-8 text-center text-rose-700'>
              <p>Không thể tải danh sách quản lý: {loadError}</p>
            </div>
          ) : managers.length === 0 ? (
            <p className='py-8 text-center text-text-secondary'>
              Chưa có tài khoản quản lý.
            </p>
          ) : (
            <div className='overflow-x-auto'>
              <table className='w-full text-left text-sm'>
                <thead className='border-b border-border text-text-secondary'>
                  <tr>
                    <th scope='col' className='py-3 pr-4'>Tên đăng nhập</th>
                    <th scope='col' className='py-3 pr-4'>Vai trò</th>
                    <th scope='col' className='py-3 pr-4'>Trạng thái</th>
                    <th scope='col' className='py-3'>Cập nhật trạng thái</th>
                  </tr>
                </thead>
                <tbody className='divide-y divide-border'>
                  {managers.map((manager) => (
                    <tr key={manager.user_id}>
                      <td className='py-3 pr-4 font-medium text-text-primary'>
                        {manager.username}
                      </td>
                      <td className='py-3 pr-4'>{getRoleLabel(manager.role)}</td>
                      <td className='py-3 pr-4'>
                        {accountStatuses.find(
                          ({ value }) => value === manager.account_status,
                        )?.label ?? manager.account_status}
                      </td>
                      <td className='py-3'>
                        <label className='sr-only' htmlFor={`manager-status-${manager.user_id}`}>
                          Trạng thái {manager.username}
                        </label>
                        <select
                          id={`manager-status-${manager.user_id}`}
                          aria-label={`Trạng thái ${manager.username}`}
                          value={manager.account_status}
                          disabled={updatingManagerId === manager.user_id}
                          onChange={(event) =>
                            handleStatusChange(manager, event.target.value)
                          }
                        >
                          {accountStatuses.map(({ value, label }) => (
                            <option key={value} value={value}>{label}</option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  )
}

export default AdminDashboard
