import { useEffect, useState } from 'react'
import api from '../api/axios'

const employeeTypeLabels = {
  PART_TIME: 'Part time (PT)',
  FULL_TIME: 'Full time (FT)',
}

const formatDate = (value) => {
  if (!value) {
    return '—'
  }

  const dateOnly = String(value).match(/^\d{4}-\d{2}-\d{2}/)?.[0]
  return dateOnly || String(value)
}

const formatStatus = (value) =>
  typeof value === 'string' && value
    ? value.replaceAll('_', ' ').toLowerCase()
    : '—'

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
            error?.response?.data?.message ||
              error.message ||
              'Unable to load your profile. Please try again.',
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
        ['Full name', profile.full_name || '—'],
        ['Phone number', profile.phone || '—'],
        ['Date of birth', formatDate(profile.date_of_birth)],
        [
          'Employee type',
          employeeTypeLabels[profile.employee_type] ||
            formatStatus(profile.employee_type),
        ],
        ['Start date', formatDate(profile.start_date)],
        ['Employment status', formatStatus(profile.employment_status)],
        ['Probation status', formatStatus(profile.probation_status)],
      ]
    : []

  return (
    <div className='animate-fade-in space-y-6'>
      <header className='page-header'>
        <h1 className='page-title'>My Profile</h1>
        <p className='page-subtitle'>View your personal and employment details.</p>
      </header>

      {loading ? (
        <p className='card p-6 text-center text-sm text-text-secondary'>
          Loading your profile...
        </p>
      ) : missingProfile ? (
        <p
          role='alert'
          className='rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800'
        >
          No employee profile is linked to your account.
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
            Try again
          </button>
        </div>
      ) : (
        <section
          className='card p-5 sm:p-6'
          aria-label='Employee profile details'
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
