import { CalendarDays, FileText, Send, X } from 'lucide-react'
import { useState } from 'react'
import { parseVietnamLocalDateTime, toVietnamDateTimeLocal } from '../../utils/overtime-time'

const initialForm = {
  request_type: 'LEAVE',
  start_date: '',
  end_date: '',
  start_time: '',
  end_time: '',
  proposed_check_in: '',
  proposed_check_out: '',
  reason: '',
}

const createInitialForm = (overtimeOnly, initialOvertimeInterval) => ({
  ...initialForm,
  request_type: overtimeOnly ? 'OVERTIME' : 'LEAVE',
  start_time: initialOvertimeInterval?.start_time
    ? toVietnamDateTimeLocal(initialOvertimeInterval.start_time)
    : '',
  end_time: initialOvertimeInterval?.end_time
    ? toVietnamDateTimeLocal(initialOvertimeInterval.end_time)
    : '',
})

const requestTypes = [
  { value: 'LEAVE', label: 'Leave' },
  { value: 'OVERTIME', label: 'Overtime' },
  { value: 'ATTENDANCE_CORRECTION', label: 'Attendance correction' },
]

const formatAttendanceTimestamp = (value, fallback) => {
  if (typeof value !== 'string' || value.trim() === '') return fallback
  const raw = value.trim()
  const timezoneAware = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw)
  const isUtcMysqlDateTime =
    /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(?::\d{2})?$/.test(raw)
  const parseValue = timezoneAware
    ? raw
    : isUtcMysqlDateTime
      ? `${raw.replace(' ', 'T')}Z`
      : raw
  const date = new Date(parseValue)
  if (Number.isNaN(date.getTime())) return raw.replace('T', ' ')

  return date.toLocaleString('en-US', {
    timeZone: 'Asia/Ho_Chi_Minh',
    dateStyle: 'medium',
    timeStyle: 'short',
  })
}

const formatAttendanceOption = (record) => {
  const checkIn = formatAttendanceTimestamp(
    record.check_in,
    'Check-in unavailable',
  )
  const checkOut = formatAttendanceTimestamp(
    record.check_out,
    'Missing check-out',
  )
  return `Attendance #${record.attendance_id} · ${checkIn} – ${checkOut}`
}

const ApplyRequestModal = ({
  open,
  onClose,
  onSubmit,
  attendanceRecords = [],
  overtimeOnly = false,
  initialOvertimeInterval = null,
}) => {
  const [form, setForm] = useState(() =>
    createInitialForm(overtimeOnly, initialOvertimeInterval),
  )
  const [dateRangeError, setDateRangeError] = useState(false)
  const [selectedAttendanceId, setSelectedAttendanceId] = useState('')
  const [submitError, setSubmitError] = useState('')

  const updateField = (event) => {
    const { name, value } = event.target
    setForm((currentForm) => ({ ...currentForm, [name]: value }))
    setDateRangeError(false)
    setSubmitError('')
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (form.request_type === 'LEAVE') {
      if (!form.start_date || !form.end_date || form.end_date < form.start_date) {
        setDateRangeError(true)
        return
      }

      const result = await onSubmit({
        request_type: 'LEAVE',
        start_date: form.start_date,
        end_date: form.end_date,
        reason: form.reason.trim(),
      })
      if (!result?.ok) {
        setSubmitError(result?.message ?? 'The request could not be submitted.')
        return
      }
      onClose()
      return
    }

    if (form.request_type === 'OVERTIME') {
      const start = parseVietnamLocalDateTime(form.start_time)
      const end = parseVietnamLocalDateTime(form.end_time)
      if (start == null || end == null || end <= start) {
        setDateRangeError(true)
        return
      }
      const result = await onSubmit({
        request_type: 'OVERTIME',
        start_time: form.start_time,
        end_time: form.end_time,
        reason: form.reason.trim(),
      })
      if (!result?.ok) {
        setSubmitError(result?.message ?? 'The request could not be submitted.')
        return
      }
      onClose()
      return
    }

    if (form.request_type === 'ATTENDANCE_CORRECTION') {
      if (!form.proposed_check_in && !form.proposed_check_out) {
        setDateRangeError(true)
        return
      }
      if (
        !attendanceRecords.some(
          (record) => record.attendance_id === Number(selectedAttendanceId),
        )
      ) {
        setSubmitError('Select an attendance record to correct.')
        return
      }
      const correctionForm = {
        request_type: form.request_type,
        check_in: form.proposed_check_in,
        check_out: form.proposed_check_out,
        reason: form.reason,
      }
      const result = await onSubmit(correctionForm, selectedAttendanceId)
      if (!result?.ok) {
        setSubmitError(result?.message ?? 'The request could not be submitted.')
        return
      }
      onClose()
      return
    }
  }

  if (!open) return null

  return (
    <div
      className='fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm'
      onClick={onClose}
    >
      <div
        className='relative w-full max-w-lg animate-fade-in rounded-2xl bg-white shadow-2xl'
        onClick={(event) => event.stopPropagation()}
      >
        <div className='flex items-center justify-between p-6 pb-0'>
          <div>
            <h2 className='text-lg font-semibold'>
              {overtimeOnly ? 'Review suggested overtime' : 'Submit a Request'}
            </h2>
            <p className='mt-0.5 text-sm text-slate-400'>
              {overtimeOnly
                ? 'Review or adjust the interval before submitting it for manager confirmation.'
                : 'Submit your request for approval'}
            </p>
          </div>
          <button
            type='button'
            onClick={onClose}
            className='rounded-lg p-2 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600'
            aria-label='Close request form'
          >
            <X className='h-5 w-5' />
          </button>
        </div>

        <form onSubmit={handleSubmit} className='space-y-5 p-6'>
          {!overtimeOnly && (
            <div>
              <label className='mb-2 flex items-center gap-2 text-sm font-medium text-slate-700'>
                <FileText className='h-4 w-4 text-slate-400' /> Request Type
              </label>
              <select
                name='request_type'
                value={form.request_type}
                onChange={updateField}
                required
              >
                {requestTypes.map((type) => (
                  <option key={type.value} value={type.value}>
                    {type.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          {form.request_type === 'ATTENDANCE_CORRECTION' && (
            <div>
              <label className='mb-2 block text-sm font-medium text-slate-700'>
                Attendance record
              </label>
              {attendanceRecords.length > 0 ? (
                <select
                  required
                  value={selectedAttendanceId}
                  onChange={(event) => {
                    setSelectedAttendanceId(event.target.value)
                    setSubmitError('')
                  }}
                >
                  <option value=''>Select a record</option>
                  {attendanceRecords.map((record) => (
                    <option
                      key={record.attendance_id}
                      value={record.attendance_id}
                    >
                      {formatAttendanceOption(record)}
                    </option>
                  ))}
                </select>
              ) : (
                <p className='text-sm text-slate-500'>
                  There are no attendance records available to correct.
                </p>
              )}
            </div>
          )}

          {form.request_type === 'ATTENDANCE_CORRECTION' ? (
            <div>
              <label className='mb-2 flex items-center gap-2 text-sm font-medium text-slate-700'>
                <CalendarDays className='h-4 w-4 text-slate-400' />
                Proposed attendance times
              </label>
              <div className='grid grid-cols-2 gap-4'>
                <div>
                  <span className='mb-1 block text-xs text-slate-400'>Check-in</span>
                  <input
                    type='datetime-local'
                    name='proposed_check_in'
                    value={form.proposed_check_in}
                    onChange={updateField}
                  />
                </div>
                <div>
                  <span className='mb-1 block text-xs text-slate-400'>Check-out</span>
                  <input
                    type='datetime-local'
                    name='proposed_check_out'
                    value={form.proposed_check_out}
                    onChange={updateField}
                    min={form.proposed_check_in || undefined}
                  />
                </div>
              </div>
              {dateRangeError && (
                <p role='alert' className='mt-2 text-sm text-rose-600'>
                  Enter at least one proposed check-in or check-out time.
                </p>
              )}
            </div>
          ) : form.request_type === 'LEAVE' ? (
            <div>
              <label className='mb-2 flex items-center gap-2 text-sm font-medium text-slate-700'>
                <CalendarDays className='h-4 w-4 text-slate-400' /> Leave dates
              </label>
              <div className='grid grid-cols-2 gap-4'>
                <label className='text-xs text-slate-500'>
                  Start date
                  <input
                    className='mt-1'
                    type='date'
                    name='start_date'
                    value={form.start_date}
                    onChange={updateField}
                    required
                  />
                </label>
                <label className='text-xs text-slate-500'>
                  End date (inclusive)
                  <input
                    className='mt-1'
                    type='date'
                    name='end_date'
                    value={form.end_date}
                    onChange={updateField}
                    min={form.start_date || undefined}
                    required
                  />
                </label>
              </div>
              {dateRangeError && (
                <p role='alert' className='mt-2 text-sm text-rose-600'>
                  Select valid dates and make sure the end date is not before
                  the start date.
                </p>
              )}
            </div>
          ) : (
            <div>
              <label className='mb-2 flex items-center gap-2 text-sm font-medium text-slate-700'>
                <CalendarDays className='h-4 w-4 text-slate-400' /> Duration
              </label>
              <div className='grid grid-cols-2 gap-4'>
                <div>
                  <span className='mb-1 block text-xs text-slate-400'>From</span>
                  <input
                    type='datetime-local'
                    name='start_time'
                    value={form.start_time}
                    onChange={updateField}
                    required
                  />
                </div>
                <div>
                  <span className='mb-1 block text-xs text-slate-400'>To</span>
                  <input
                    type='datetime-local'
                    name='end_time'
                    value={form.end_time}
                    onChange={updateField}
                    min={form.start_time || undefined}
                    required
                  />
                </div>
              </div>
              {dateRangeError && (
                <p role='alert' className='mt-2 text-sm text-rose-600'>
                  Enter valid Vietnam-local times, with the end later than the
                  start. Overnight intervals are supported.
                </p>
              )}
            </div>
          )}

          <div>
            <label className='mb-2 flex items-center gap-2 text-sm font-medium text-slate-700'>
              Reason
            </label>
            <textarea
              name='reason'
              value={form.reason}
              onChange={updateField}
              required
              rows={3}
              className='resize-none'
              placeholder='Briefly describe your request...'
            />
          </div>

          {submitError && (
            <p role='alert' className='text-sm text-rose-600'>
              {submitError}
            </p>
          )}

          <div className='flex gap-3 pt-2'>
            <button
              onClick={onClose}
              type='button'
              className='btn-secondary flex-1'
            >
              Cancel
            </button>
            <button
              type='submit'
              className='btn-primary flex flex-1 items-center justify-center gap-2'
            >
              <Send className='h-4 w-4' />
              Submit
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

export default ApplyRequestModal