import { useEffect, useState } from 'react'
import api from '../api/axios'
import {
  getEmployeeTypeLabel,
  getStatusLabel,
  getUserFacingApiError,
} from '../utils/uiText'

const formatDate = (value) => {
  if (!value) {
    return '—'
  }

  const dateOnly = String(value).match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!dateOnly) return '—'
  const [, year, month, day] = dateOnly
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)))
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date)
}

const formatStatus = (value) => getStatusLabel(value)

const Profile = () => {
  const [profile, setProfile] = useState(null)
  const [loading, setLoading] = useState(true)
  const [missingProfile, setMissingProfile] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [retryCount, setRetryCount] = useState(0)

  useEffect(() => {
    let active = true

    const fetchProfile = async () => {
      setLoading(true)
      setMissingProfile(false)
      setLoadError('')

      try {
        const response = await api.get('/employees/me')
        const employeeProfile = response?.data?.data

        if (
          !employeeProfile ||
          typeof employeeProfile !== 'object' ||
          Array.isArray(employeeProfile)
        ) {
          throw new Error('The server returned an invalid employee profile.')
        }

        if (active) {
          setProfile(employeeProfile)
        }
      } catch (error) {
        if (active && error?.response?.status === 404) {
          setMissingProfile(true)
        } else if (active) {
          setLoadError(
            getUserFacingApiError(
              error,
              'Không thể tải hồ sơ của bạn. Vui lòng thử lại.',
            ),
          )
        }
      } finally {
        if (active) {
          setLoading(false)
        }
      }
    }

    fetchProfile()
    return () => {
      active = false
    }
  }, [retryCount])

  const fields = profile
    ? [
        ['Họ và tên', profile.full_name || '—'],
        ['Số điện thoại', profile.phone || '—'],
        ['Ngày sinh', formatDate(profile.date_of_birth)],
        [
          'Loại nhân viên',
          getEmployeeTypeLabel(profile.employee_type),
        ],
        ['Ngày bắt đầu', formatDate(profile.start_date)],
        ['Trạng thái làm việc', formatStatus(profile.employment_status)],
        ['Trạng thái thử việc', formatStatus(profile.probation_status)],
      ]
    : []

  return (
    <div className='animate-fade-in space-y-6'>
      <header className='page-header'>
        <h1 className='page-title'>Hồ sơ của tôi</h1>
        <p className='page-subtitle'>Xem thông tin cá nhân và công việc của bạn.</p>
      </header>

      {loading ? (
        <p className='card p-6 text-center text-sm text-text-secondary'>
          Đang tải hồ sơ...
        </p>
      ) : missingProfile ? (
        <p
          role='alert'
          className='rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800'
        >
          Tài khoản của bạn chưa được liên kết với hồ sơ nhân viên.
        </p>
      ) : loadError ? (
        <div className='space-y-3'>
          <p
            role='alert'
            className='rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700'
          >
            {loadError}
          </p>
          <button
            type='button'
            className='btn-secondary'
            onClick={() => setRetryCount((count) => count + 1)}
          >
            Thử lại
          </button>
        </div>
      ) : (
        <section
          className='card p-5 sm:p-6'
          aria-label='Thông tin hồ sơ nhân viên'
        >
          <dl className='grid grid-cols-1 gap-5 sm:grid-cols-2'>
            {fields.map(([label, value]) => (
              <div key={label}>
                <dt className='text-sm text-text-secondary'>{label}</dt>
                <dd className='mt-1 font-medium text-text-primary'>{value}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
    </div>
  )
}

export default Profile
