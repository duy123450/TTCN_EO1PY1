import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import api from '../api/axios'

const formatDate = (value) => {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? String(value)
    : new Intl.DateTimeFormat('en', {
        dateStyle: 'medium',
        timeZone: 'Asia/Ho_Chi_Minh',
      }).format(date)
}

const AdminDashboard = () => {
  const [managers, setManagers] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [creating, setCreating] = useState(false)
  const [statusDrafts, setStatusDrafts] = useState({})
  const [updatingId, setUpdatingId] = useState(null)

  const loadManagers = async () => {
    setLoading(true)
    setLoadError('')
    try {
      const response = await api.get('/admin/managers')
      const records = response?.data?.data
      if (!Array.isArray(records)) {
        throw new Error('The server returned an invalid manager account list.')
      }
      setManagers(records)
      setStatusDrafts({})
    } catch (error) {
      setLoadError(
        error?.response?.data?.message ||
          error.message ||
          'Unable to load manager accounts.',
      )
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let active = true
    const fetchManagers = async () => {
      try {
        const response = await api.get('/admin/managers')
        const records = response?.data?.data
        if (!Array.isArray(records)) {
          throw new Error('The server returned an invalid manager account list.')
        }
        if (active) {
          setManagers(records)
          setLoadError('')
        }
      } catch (error) {
        if (active) {
          setLoadError(
            error?.response?.data?.message ||
              error.message ||
              'Unable to load manager accounts.',
          )
        }
      } finally {
        if (active) setLoading(false)
      }
    }
    fetchManagers()
    return () => {
      active = false
    }
  }, [])

  const handleCreateManager = async (event) => {
    event.preventDefault()
    if (creating) return
    setCreating(true)
    try {
      const response = await api.post('/admin/managers', {
        username: username.trim(),
        password,
      })
      const createdManager = response?.data?.data
      if (!createdManager?.user_id) {
        throw new Error('The server did not return the created manager account.')
      }
      setManagers((current) => [...current, createdManager])
      setUsername('')
      setPassword('')
      toast.success('Manager account created.')
    } catch (error) {
      toast.error(
        error?.response?.data?.message ||
          error.message ||
          'Unable to create manager account.',
      )
    } finally {
      setCreating(false)
    }
  }

  const handleStatusUpdate = async (manager) => {
    const nextStatus = statusDrafts[manager.user_id] ?? manager.account_status
    if (nextStatus === manager.account_status || updatingId !== null) return

    setUpdatingId(manager.user_id)
    try {
      const response = await api.patch(
        `/admin/managers/${manager.user_id}/status`,
        { account_status: nextStatus },
      )
      const updatedManager = response?.data?.data
      if (updatedManager?.account_status !== nextStatus) {
        throw new Error('The server did not return the updated account status.')
      }
      setManagers((current) =>
        current.map((item) =>
          item.user_id === manager.user_id
            ? { ...item, account_status: nextStatus }
            : item,
        ),
      )
      setStatusDrafts((current) => {
        const next = { ...current }
        delete next[manager.user_id]
        return next
      })
      toast.success('Manager account status updated.')
    } catch (error) {
      toast.error(
        error?.response?.data?.message ||
          error.message ||
          'Unable to update manager account status.',
      )
    } finally {
      setUpdatingId(null)
    }
  }

  return (
    <div className='min-h-screen bg-background p-6 sm:p-10'>
      <div className='mx-auto max-w-6xl space-y-8'>
        <header>
          <p className='mb-2 text-sm font-medium text-brand'>
            CRANE TEA · SYSTEM ADMINISTRATION
          </p>
          <h1 className='text-3xl font-semibold text-text-primary'>
            Admin Dashboard
          </h1>
          <p className='mt-2 text-text-secondary'>
            Manage store manager accounts and their access to the system.
          </p>
        </header>

        <section className='rounded-xl border border-border bg-surface p-6'>
          <h2 className='text-lg font-semibold text-text-primary'>
            Create manager account
          </h2>
          <form
            onSubmit={handleCreateManager}
            className='mt-5 grid grid-cols-1 gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end'
          >
            <div>
              <label htmlFor='manager-username' className='mb-2 block text-sm text-text-secondary'>
                Username
              </label>
              <input
                id='manager-username'
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                autoComplete='off'
                maxLength={50}
                required
                className='w-full'
              />
            </div>
            <div>
              <label htmlFor='manager-password' className='mb-2 block text-sm text-text-secondary'>
                Initial password
              </label>
              <input
                id='manager-password'
                type='password'
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete='new-password'
                required
                className='w-full'
              />
            </div>
            <button
              type='submit'
              disabled={creating || !username.trim() || !password}
              className='btn-primary disabled:cursor-not-allowed disabled:opacity-50'
            >
              {creating ? 'Creating…' : 'Create manager'}
            </button>
          </form>
        </section>

        <section className='rounded-xl border border-border bg-surface p-6'>
          <div className='mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between'>
            <div>
              <h2 className='text-lg font-semibold text-text-primary'>
                Manager accounts
              </h2>
              <p className='mt-1 text-sm text-text-secondary'>
                {managers.length} account{managers.length === 1 ? '' : 's'}
              </p>
            </div>
            <button
              type='button'
              onClick={() => void loadManagers()}
              disabled={loading}
              className='btn-secondary disabled:opacity-50'
            >
              Refresh
            </button>
          </div>

          {loading ? (
            <p role='status' className='py-8 text-center text-text-secondary'>
              Loading manager accounts…
            </p>
          ) : loadError ? (
            <div className='space-y-3'>
              <p role='alert' className='text-sm text-rose-700'>{loadError}</p>
              <button type='button' onClick={() => void loadManagers()} className='btn-secondary'>
                Try again
              </button>
            </div>
          ) : managers.length === 0 ? (
            <p className='py-8 text-center text-sm text-text-secondary'>
              No manager accounts have been created.
            </p>
          ) : (
            <div className='overflow-x-auto'>
              <table className='w-full min-w-[620px] text-left text-sm'>
                <thead className='border-b border-border text-text-secondary'>
                  <tr>
                    <th className='px-3 py-3 font-medium'>Username</th>
                    <th className='px-3 py-3 font-medium'>Created</th>
                    <th className='px-3 py-3 font-medium'>Account status</th>
                    <th className='px-3 py-3 font-medium'>Update</th>
                  </tr>
                </thead>
                <tbody className='divide-y divide-border'>
                  {managers.map((manager) => {
                    const selectedStatus =
                      statusDrafts[manager.user_id] ?? manager.account_status
                    return (
                      <tr key={manager.user_id}>
                        <td className='px-3 py-4 font-medium text-text-primary'>
                          {manager.username}
                        </td>
                        <td className='px-3 py-4 text-text-secondary'>
                          {formatDate(manager.created_at)}
                        </td>
                        <td className='px-3 py-4 text-text-secondary'>
                          {manager.account_status}
                        </td>
                        <td className='px-3 py-4'>
                          <div className='flex items-center gap-2'>
                            <select
                              aria-label={`Status for ${manager.username}`}
                              value={selectedStatus}
                              onChange={(event) =>
                                setStatusDrafts((current) => ({
                                  ...current,
                                  [manager.user_id]: event.target.value,
                                }))
                              }
                              className='w-auto'
                            >
                              <option value='ACTIVE'>Active</option>
                              <option value='LOCKED'>Locked</option>
                              <option value='INACTIVE'>Inactive</option>
                            </select>
                            <button
                              type='button'
                              onClick={() => void handleStatusUpdate(manager)}
                              disabled={
                                selectedStatus === manager.account_status ||
                                updatingId !== null
                              }
                              className='btn-secondary disabled:cursor-not-allowed disabled:opacity-50'
                            >
                              {updatingId === manager.user_id ? 'Saving…' : 'Save'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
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
