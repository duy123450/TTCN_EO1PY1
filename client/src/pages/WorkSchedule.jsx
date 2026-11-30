import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import toast from 'react-hot-toast'
import api from '../api/axios'
import EmployeeScheduleView from '../components/schedule/EmployeeScheduleView'
import ManagerScheduleView from '../components/schedule/ManagerScheduleView'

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

const addDays = (date, days) => {
  const result = new Date(date)
  result.setDate(result.getDate() + days)
  return result
}

const getMonday = (date) => {
  const monday = new Date(date)
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7))
  monday.setHours(0, 0, 0, 0)
  return monday
}

const getApiErrorMessage = (error, fallback) =>
  error?.response?.data?.message || error.message || fallback

const isPublished = (value) => value === true || Number(value) === 1

const shiftPayload = (shift) => ({
  employee_id: shift.employee_id,
  work_date: shift.work_date,
  start_time: shift.start_time,
  end_time: shift.end_time,
})

const sameShift = (left, right) =>
  JSON.stringify(shiftPayload(left)) === JSON.stringify(shiftPayload(right))

const WorkSchedule = () => {
  const { role } = useOutletContext()
  const [weekStart, setWeekStart] = useState(() =>
    toDateKey(addDays(getMonday(new Date()), 7)),
  )
  const [employees, setEmployees] = useState([])
  const [availability, setAvailability] = useState([])
  const [savedShifts, setSavedShifts] = useState([])
  const [workingShifts, setWorkingShifts] = useState([])
  const [published, setPublished] = useState(false)
  const [loadedWeekStart, setLoadedWeekStart] = useState('')
  const [refreshing, setRefreshing] = useState(false)
  const [savingDraft, setSavingDraft] = useState(false)
  const [publishing, setPublishing] = useState(false)
  const [loadError, setLoadError] = useState('')
  const nextTemporaryShiftId = useRef(-1)
  const weekEnd = toDateKey(addDays(parseDateKey(weekStart), 6))
  const loading = loadedWeekStart !== weekStart || refreshing

  const weekDays = useMemo(
    () =>
      DAY_NAMES.map((dayName, index) => {
        const date = addDays(parseDateKey(weekStart), index)
        return { dayName, date, dateKey: toDateKey(date) }
      }),
    [weekStart],
  )

  const loadWeekData = useCallback(
    async (isActive = () => true) => {
      try {
        const requests = [
          api.get('/shifts', {
            params: { week_start: weekStart, week_end: weekEnd },
          }),
        ]
        if (role === 'MANAGER') {
          requests.push(
            api.get('/employees'),
            api.get('/availability', { params: { week_start: weekStart } }),
          )
        }

        const [shiftResponse, employeeResponse, availabilityResponse] =
          await Promise.all(requests)
        const allShifts = shiftResponse?.data?.data
        if (!Array.isArray(allShifts)) {
          throw new Error('The server returned invalid schedule data.')
        }

        const activeShifts = allShifts.filter(
          (shift) => shift.shift_status !== 'CANCELLED',
        )
        const nextEmployees = employeeResponse?.data?.data
        const nextAvailability = availabilityResponse?.data?.data
        if (
          role === 'MANAGER' &&
          (!Array.isArray(nextEmployees) || !Array.isArray(nextAvailability))
        ) {
          throw new Error('The server returned invalid scheduling data.')
        }

        if (!isActive()) return

        setLoadError('')
        setSavedShifts(activeShifts)
        setWorkingShifts(activeShifts.map((shift) => ({ ...shift })))
        setPublished(isPublished(shiftResponse?.data?.meta?.is_published))
        if (role === 'MANAGER') {
          setEmployees(
            nextEmployees.filter(
              (employee) =>
                employee.account_status === 'ACTIVE' &&
                employee.employment_status === 'ACTIVE',
            ),
          )
          setAvailability(nextAvailability)
        }
        return true
      } catch (error) {
        if (isActive()) {
          setLoadError(
            getApiErrorMessage(
              error,
              'Unable to load the weekly schedule. Please try again.',
            ),
          )
        }
        return false
      } finally {
        if (isActive()) {
          setLoadedWeekStart(weekStart)
        }
      }
    },
    [role, weekEnd, weekStart],
  )

  useEffect(() => {
    let active = true
    void Promise.resolve().then(() => loadWeekData(() => active))
    return () => {
      active = false
    }
  }, [loadWeekData])

  const changeWeek = (offset) => {
    setLoadError('')
    setWeekStart((currentWeek) =>
      toDateKey(addDays(parseDateKey(currentWeek), offset * 7)),
    )
  }

  const retryLoad = async () => {
    setRefreshing(true)
    await loadWeekData()
    setRefreshing(false)
  }

  const updateWorkingShifts = (update) => {
    setWorkingShifts((currentShifts) => update(currentShifts))
  }

  const handleAddShift = (values) => {
    updateWorkingShifts((shifts) => [
      ...shifts,
      {
        shift_id: nextTemporaryShiftId.current--,
        ...values,
        shift_status: 'DRAFT',
      },
    ])
  }

  const handleUpdateShift = (shiftId, values) => {
    updateWorkingShifts((shifts) =>
      shifts.map((shift) =>
        shift.shift_id === shiftId ? { ...shift, ...values } : shift,
      ),
    )
  }

  const handleDeleteShift = (shiftId) => {
    updateWorkingShifts((shifts) =>
      shifts.filter((shift) => shift.shift_id !== shiftId),
    )
  }

  const hasUnsavedChanges = !sameShiftLists(savedShifts, workingShifts)
  const hasDraftShifts = workingShifts.some(
    (shift) => shift.shift_status === 'DRAFT' || shift.shift_id < 0,
  )

  const handleSaveDraft = async () => {
    if (savingDraft || !hasUnsavedChanges) return

    setSavingDraft(true)
    setLoadError('')
    const savedById = new Map(
      savedShifts.map((shift) => [shift.shift_id, shift]),
    )
    const workingById = new Map(
      workingShifts.map((shift) => [shift.shift_id, shift]),
    )

    try {
      for (const shift of savedShifts) {
        if (!workingById.has(shift.shift_id)) {
          await api.patch(`/shifts/${shift.shift_id}/cancel`)
        }
      }

      for (const shift of workingShifts) {
        if (shift.shift_id < 0) {
          await api.post('/shifts', shiftPayload(shift))
          continue
        }

        const previousShift = savedById.get(shift.shift_id)
        if (previousShift && !sameShift(previousShift, shift)) {
          await api.put(`/shifts/${shift.shift_id}`, shiftPayload(shift))
        }
      }

      const refreshed = await loadWeekData()
      if (refreshed) {
        toast.success('Schedule draft saved.')
      } else {
        toast.error('Draft saved, but the schedule could not be refreshed.')
      }
    } catch (error) {
      await loadWeekData()
      const message = getApiErrorMessage(
        error,
        'Unable to save the schedule draft. Please try again.',
      )
      setLoadError(message)
      toast.error(message)
    } finally {
      setSavingDraft(false)
    }
  }

  const handlePublish = async () => {
    if (publishing || savingDraft || hasUnsavedChanges) return

    setPublishing(true)
    setLoadError('')
    try {
      await api.post('/shifts/publish', {
        week_start: weekStart,
        week_end: weekEnd,
      })
      const refreshed = await loadWeekData()
      if (refreshed) {
        toast.success('Weekly schedule published.')
      } else {
        toast.error('Schedule published, but the status could not be refreshed.')
      }
    } catch (error) {
      const message = getApiErrorMessage(
        error,
        'Unable to publish the weekly schedule. Please try again.',
      )
      setLoadError(message)
      toast.error(message)
    } finally {
      setPublishing(false)
    }
  }

  if (role !== 'MANAGER' && role !== 'EMPLOYEE') {
    return (
      <p className='py-12 text-center text-text-secondary'>
        Work Schedule is unavailable for this role.
      </p>
    )
  }

  return (
    <div className='animate-fade-in space-y-6'>
      <header className='page-header'>
        <h1 className='page-title'>
          {role === 'MANAGER' ? 'Work Schedule' : 'My Schedule'}
        </h1>
        <p className='page-subtitle'>
          {role === 'MANAGER'
            ? 'Prepare and publish the weekly employee schedule.'
            : 'View your published shifts and OFF days for the selected week.'}
        </p>
      </header>

      <section className='flex flex-col gap-3 rounded-xl border border-border bg-surface p-4 sm:flex-row sm:items-center sm:justify-between'>
        <div>
          <p className='text-xs font-semibold uppercase tracking-wide text-text-secondary'>
            Selected week
          </p>
          <p className='mt-1 font-semibold text-text-primary'>
            {new Intl.DateTimeFormat('en', {
              month: 'short',
              day: 'numeric',
              year: 'numeric',
            }).format(parseDateKey(weekStart))}{' '}
            –{' '}
            {new Intl.DateTimeFormat('en', {
              month: 'short',
              day: 'numeric',
              year: 'numeric',
            }).format(parseDateKey(weekEnd))}
          </p>
          <p className='mt-1 text-xs text-text-secondary'>
            Monday through Sunday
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

      {loading ? (
        <p role='status' className='py-12 text-center text-text-secondary'>
          Loading weekly schedule…
        </p>
      ) : role === 'MANAGER' ? (
        <ManagerScheduleView
          employees={employees}
          days={weekDays}
          weekStart={weekStart}
          weekEnd={weekEnd}
          shifts={workingShifts}
          availability={availability}
          hasUnsavedChanges={hasUnsavedChanges}
          hasDraftShifts={hasDraftShifts}
          isPublished={published}
          isSaving={savingDraft}
          isPublishing={publishing}
          onAddShift={handleAddShift}
          onUpdateShift={handleUpdateShift}
          onDeleteShift={handleDeleteShift}
          onSaveDraft={handleSaveDraft}
          onPublish={handlePublish}
        />
      ) : (
        <EmployeeScheduleView
          days={weekDays}
          shifts={savedShifts}
          isPublished={published}
        />
      )}
    </div>
  )
}

const sameShiftLists = (left, right) =>
  left.length === right.length &&
  left.every((shift, index) => {
    const other = right[index]
    return (
      shift.shift_id === other.shift_id &&
      shift.shift_status === other.shift_status &&
      sameShift(shift, other)
    )
  })

export default WorkSchedule
