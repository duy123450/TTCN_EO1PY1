import { useCallback, useEffect, useMemo, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import api from '../api/axios'
import AvailabilityForm from '../components/availability/AvailabilityForm'
import AvailabilityOverview from '../components/availability/AvailabilityOverview'

const DAY_NAMES = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
]

const toDateKey = (date) => {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

const parseDateKey = (dateKey) => {
  const [year, month, day] = dateKey.split('-').map(Number)
  return new Date(year, month - 1, day)
}

const getMonday = (date) => {
  const monday = new Date(date)
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7))
  monday.setHours(0, 0, 0, 0)
  return monday
}

const addDays = (date, days) => {
  const result = new Date(date)
  result.setDate(result.getDate() + days)
  return result
}

const formatDate = (date) =>
  new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' }).format(date)

const getApiErrorMessage = (error, fallback) =>
  error?.response?.data?.message || error.message || fallback

const isAvailabilityLocked = (value) => value === true || Number(value) === 1

const Availability = () => {
  const { role } = useOutletContext()
  const [availability, setAvailability] = useState([])
  const [employees, setEmployees] = useState([])
  const [weekStart, setWeekStart] = useState(() =>
    toDateKey(addDays(getMonday(new Date()), 7)),
  )
  const [isLocked, setIsLocked] = useState(false)
  const [loadedWeekStart, setLoadedWeekStart] = useState('')
  const [refreshing, setRefreshing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [saveError, setSaveError] = useState('')
  const isManager = role === 'MANAGER'
  const loading = loadedWeekStart !== weekStart || refreshing
  const weekEnd = toDateKey(addDays(parseDateKey(weekStart), 6))
  const weekLabel = `${formatDate(parseDateKey(weekStart))} – ${formatDate(parseDateKey(weekEnd))}`

  const loadAvailability = useCallback(
    async (isActive = () => true) => {
      try {
        const availabilityRequest = api.get('/availability', {
          params: { week_start: weekStart },
        })
        const requests =
          role === 'MANAGER'
            ? [availabilityRequest, api.get('/employees')]
            : [availabilityRequest]
        const [availabilityResponse, employeesResponse] =
          await Promise.all(requests)
        const records = availabilityResponse?.data?.data
        const employeeList = employeesResponse?.data?.data
        if (
          !Array.isArray(records) ||
          (role === 'MANAGER' && !Array.isArray(employeeList))
        ) {
          throw new Error('The server returned invalid availability data.')
        }

        if (!isActive()) return

        setLoadError('')
        setSaveError('')
        setAvailability(records)
        setIsLocked(
          isAvailabilityLocked(
            availabilityResponse?.data?.meta?.is_locked,
          ),
        )
        if (role === 'MANAGER') {
          setEmployees(
            employeeList.filter(
              (employee) =>
                employee.account_status === 'ACTIVE' &&
                employee.employment_status === 'ACTIVE',
            ),
          )
        }
      } catch (error) {
        if (isActive()) {
          setLoadError(
            getApiErrorMessage(
              error,
              'Unable to load availability. Please try again.',
            ),
          )
        }
      } finally {
        if (isActive()) {
          setLoadedWeekStart(weekStart)
        }
      }
    },
    [role, weekStart],
  )

  useEffect(() => {
    let active = true
    void Promise.resolve().then(() => loadAvailability(() => active))
    return () => {
      active = false
    }
  }, [loadAvailability])

  const changeWeek = (offset) => {
    setLoadError('')
    setSaveError('')
    setWeekStart((currentWeek) =>
      toDateKey(addDays(parseDateKey(currentWeek), offset * 7)),
    )
  }

  const retryLoad = async () => {
    setRefreshing(true)
    await loadAvailability()
    setRefreshing(false)
  }

  const weekAvailability = useMemo(
    () => availability.filter((record) => record.week_start === weekStart),
    [availability, weekStart],
  )

  const saveEmployeeAvailability = async (records) => {
    setSaving(true)
    setSaveError('')
    try {
      const response = await api.put('/availability/me', {
        week_start: weekStart,
        availability: records,
      })
      const savedRecords = response?.data?.data
      if (!Array.isArray(savedRecords)) {
        throw new Error('The server did not return the saved availability.')
      }
      setAvailability(savedRecords)
      setIsLocked(
        isAvailabilityLocked(response?.data?.meta?.is_locked),
      )
      return true
    } catch (error) {
      if (error?.response?.status === 409) {
        setIsLocked(true)
      }
      setSaveError(
        getApiErrorMessage(
          error,
          'Unable to save availability. Please try again.',
        ),
      )
      return false
    } finally {
      setSaving(false)
    }
  }

  if (role !== 'MANAGER' && role !== 'EMPLOYEE') {
    return (
      <p className='py-12 text-center text-text-secondary'>
        Availability is unavailable for this role.
      </p>
    )
  }

  return (
    <div className='animate-fade-in space-y-6'>
      <header className='page-header'>
        <h1 className='page-title'>
          {isManager ? 'Employee Availability' : 'My Availability'}
        </h1>
        <p className='page-subtitle'>
          {isManager
            ? 'Review employee availability when preparing the weekly work schedule.'
            : 'Set the times you are available to work for the selected week.'}
        </p>
      </header>

      <section className='flex flex-col gap-3 rounded-xl border border-border bg-surface p-4 sm:flex-row sm:items-center sm:justify-between'>
        <div>
          <p className='text-xs font-semibold uppercase tracking-wide text-text-secondary'>
            Week of
          </p>
          <p className='mt-1 font-semibold text-text-primary'>{weekLabel}</p>
          <p className='mt-1 text-xs text-text-secondary'>
            Monday, {formatDate(parseDateKey(weekStart))} – Sunday,{' '}
            {formatDate(parseDateKey(weekEnd))}
          </p>
        </div>
        <div className='flex gap-2'>
          <button
            type='button'
            onClick={() => changeWeek(-1)}
            className='btn-secondary'
          >
            Previous week
          </button>
          <button
            type='button'
            onClick={() => changeWeek(1)}
            className='btn-secondary'
          >
            Next week
          </button>
        </div>
      </section>

      {isManager && (
        <p className='rounded-lg border border-gold/30 bg-gold-light/40 px-4 py-3 text-sm text-text-secondary'>
          Employee availability becomes read-only after this week’s schedule is
          published.
        </p>
      )}

      {loadError && (
        <p role='alert' className='rounded-lg bg-rose-50 px-4 py-3 text-sm text-rose-700'>
          {loadError}
          <button
            type='button'
            onClick={() => void retryLoad()}
            className='ml-2 font-semibold underline'
          >
            Retry
          </button>
        </p>
      )}
      {saveError && (
        <p role='alert' className='rounded-lg bg-rose-50 px-4 py-3 text-sm text-rose-700'>
          {saveError}
        </p>
      )}

      {loading ? (
        <p role='status' className='py-12 text-center text-text-secondary'>
          Loading availability…
        </p>
      ) : loadError ? null : isManager ? (
        <AvailabilityOverview
          employees={employees}
          availability={weekAvailability}
          weekStart={weekStart}
          dayNames={DAY_NAMES}
        />
      ) : (
        <AvailabilityForm
          key={weekStart}
          records={weekAvailability}
          dayNames={DAY_NAMES}
          locked={isLocked}
          saving={saving}
          onSave={saveEmployeeAvailability}
        />
      )}
    </div>
  )
}

export default Availability
