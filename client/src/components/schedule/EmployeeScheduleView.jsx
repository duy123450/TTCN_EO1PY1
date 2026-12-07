import { useState } from 'react'

const formatTime = (value) => {
  if (typeof value !== 'string') return '—'
  const match = value.match(/^([01]\d|2[0-3]):([0-5]\d)/)
  if (!match) return '—'
  const date = new Date(2000, 0, 1, Number(match[1]), Number(match[2]))
  return new Intl.DateTimeFormat('vi-VN', {
    hour: 'numeric',
    minute: '2-digit',
  }).format(date)
}

const formatDate = (date) =>
  new Intl.DateTimeFormat('vi-VN', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(date)

const toInputTime = (value) =>
  typeof value === 'string' ? value.slice(0, 5) : ''

const EmployeeScheduleView = ({
  days,
  shifts,
  isPublished,
  onRequestExchange,
  exchangeActionPending,
}) => {
  const [requestingShift, setRequestingShift] = useState(null)
  const [wholeShift, setWholeShift] = useState(true)
  const [startTime, setStartTime] = useState('')
  const [endTime, setEndTime] = useState('')
  const [formError, setFormError] = useState('')

  const openExchangeForm = (shift) => {
    setRequestingShift(shift)
    setWholeShift(true)
    setStartTime(toInputTime(shift.start_time))
    setEndTime(toInputTime(shift.end_time))
    setFormError('')
  }

  const submitExchangeRequest = async (event) => {
    event.preventDefault()
    if (!requestingShift) return
    if (!startTime || !endTime || endTime <= startTime) {
      setFormError('Vui lòng chọn khoảng thời gian hợp lệ.')
      return
    }

    const created = await onRequestExchange({
      shift_id: requestingShift.shift_id,
      start_time: startTime,
      end_time: endTime,
    })
    if (created) setRequestingShift(null)
  }

  if (!isPublished) {
    return (
      <p className='card p-6 text-center text-sm text-text-secondary'>
        Chưa có lịch làm việc được công bố cho tuần này. Lịch nháp không hiển thị
        tại đây.
      </p>
    )
  }

  const ownShifts = [...shifts].sort(
    (a, b) =>
      a.work_date.localeCompare(b.work_date) ||
      a.start_time.localeCompare(b.start_time),
  )

  return (
    <section className='card overflow-hidden'>
      <div className='flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-4 sm:px-6'>
        <div>
          <h2 className='font-semibold text-text-primary'>
            Lịch làm việc đã công bố
          </h2>
          <p className='mt-1 text-sm text-text-secondary'>
            Các ca làm được phân công và ngày nghỉ của bạn.
          </p>
        </div>
        <span className='rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800'>
          Đã công bố
        </span>
      </div>

      <div className='divide-y divide-border'>
        {days.map((day) => {
          const dayShifts = ownShifts.filter(
            (shift) => shift.work_date === day.dateKey,
          )

          return (
            <div
              key={day.dateKey}
              className='flex flex-col gap-2 px-4 py-4 sm:flex-row sm:items-start sm:gap-6 sm:px-6'
            >
              <div className='w-36 shrink-0'>
                <p className='font-medium text-text-primary'>{day.dayName}</p>
                <p className='text-sm text-text-secondary'>
                  {formatDate(day.date)}
                </p>
              </div>
              {dayShifts.length > 0 ? (
                <ul className='space-y-2'>
                  {dayShifts.map((shift) => (
                    <li
                      key={shift.shift_id}
                      className='rounded-lg bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-900'
                    >
                      <div className='flex flex-wrap items-center justify-between gap-3'>
                        <span>
                          {formatTime(shift.start_time)} –{' '}
                          {formatTime(shift.end_time)}
                        </span>
                        {onRequestExchange && (
                          <button
                            type='button'
                            className='btn-secondary'
                            onClick={() => openExchangeForm(shift)}
                            disabled={exchangeActionPending}
                          >
                            Yêu cầu đổi ca
                          </button>
                        )}
                      </div>
                      {requestingShift?.shift_id === shift.shift_id && (
                        <form
                          className='mt-3 space-y-3 rounded-lg border border-border bg-surface p-4 text-text-primary'
                          onSubmit={submitExchangeRequest}
                        >
                          <label className='flex items-center gap-2 text-sm'>
                            <input
                              type='checkbox'
                              checked={wholeShift}
                              onChange={(event) => {
                                const isWholeShift = event.target.checked
                                setWholeShift(isWholeShift)
                                if (isWholeShift) {
                                  setStartTime(toInputTime(shift.start_time))
                                  setEndTime(toInputTime(shift.end_time))
                                }
                              }}
                            />
                            Toàn bộ ca
                          </label>
                          <p className='text-xs text-text-secondary'>
                            Bỏ chọn để yêu cầu nhận thay một phần ca.
                          </p>
                          <div className='grid gap-3 sm:grid-cols-2'>
                            <label className='block text-sm'>
                              Bắt đầu
                              <input
                                className='mt-1 w-full'
                                type='time'
                                required
                                value={startTime}
                                disabled={wholeShift}
                                onChange={(event) =>
                                  setStartTime(event.target.value)
                                }
                              />
                            </label>
                            <label className='block text-sm'>
                              Kết thúc
                              <input
                                className='mt-1 w-full'
                                type='time'
                                required
                                value={endTime}
                                disabled={wholeShift}
                                onChange={(event) =>
                                  setEndTime(event.target.value)
                                }
                              />
                            </label>
                          </div>
                          {formError && (
                            <p role='alert' className='text-sm text-rose-700'>
                              {formError}
                            </p>
                          )}
                          <div className='flex gap-2'>
                            <button
                              type='submit'
                              className='btn-primary'
                              disabled={exchangeActionPending}
                            >
                              {exchangeActionPending
                                ? 'Đang gửi...'
                                : 'Gửi yêu cầu'}
                            </button>
                            <button
                              type='button'
                              className='btn-secondary'
                              onClick={() => setRequestingShift(null)}
                              disabled={exchangeActionPending}
                            >
                              Hủy
                            </button>
                          </div>
                        </form>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className='rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-text-secondary'>
                  Nghỉ
                </p>
              )}
            </div>
          )
        })}
      </div>
    </section>
  )
}

export default EmployeeScheduleView
