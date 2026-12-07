import { useState } from 'react'
import { LogInIcon, LogOutIcon } from 'lucide-react'

const formatCheckInTime = (value) => {
  if (typeof value !== 'string' || value.trim() === '') return 'Không có thời gian'
  const mysqlDate = value.match(
    /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/,
  )
  const date = mysqlDate
    ? new Date(
        `${mysqlDate[1]}-${mysqlDate[2]}-${mysqlDate[3]}T${mysqlDate[4]}:${mysqlDate[5]}:${mysqlDate[6] ?? '00'}Z`,
      )
    : new Date(value)
  if (Number.isNaN(date.getTime())) return 'Không có thời gian'
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date)
}

const CheckInButton = ({
  openRecord,
  assignedShifts,
  processing = false,
  onCheckIn,
  onCheckOut,
}) => {
  const [feedback, setFeedback] = useState(null)
  const [selectedShiftId, setSelectedShiftId] = useState('')
  const hasOpenSession = Boolean(openRecord)
  const selectedShift =
    assignedShifts.find(
      (shift) => shift.shift_id === Number(selectedShiftId),
    ) ?? assignedShifts[0]
  const canCheckIn = hasOpenSession || Boolean(selectedShift)

  const handleAction = async () => {
    if (processing) return
    setFeedback(null)
    const result = hasOpenSession
      ? await onCheckOut()
      : await onCheckIn(selectedShift)
    setFeedback(result)
  }

  return (
    <section className='card flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6'>
      <div>
        <h2 className='font-semibold text-text-primary'>
          {hasOpenSession ? 'Phiên chấm công đang diễn ra' : 'Hôm nay'}
        </h2>
        <p className='mt-1 text-sm text-text-secondary'>
          {hasOpenSession
            ? `Đã chấm công vào lúc ${formatCheckInTime(openRecord.check_in)}.`
            : selectedShift
              ? `Ca làm đã công bố #${selectedShift.shift_id}: ${selectedShift.start_time}–${selectedShift.end_time}.`
              : 'Hôm nay bạn chưa được phân ca đã công bố nên không thể chấm công vào.'}
        </p>
        {!hasOpenSession && assignedShifts.length > 1 && (
          <label className='mt-3 flex max-w-sm flex-col gap-1 text-sm text-text-secondary'>
            Chọn ca làm hôm nay
            <select
              value={selectedShift?.shift_id ?? ''}
              onChange={(event) => setSelectedShiftId(event.target.value)}
            >
              {assignedShifts.map((shift) => (
                <option key={shift.shift_id} value={shift.shift_id}>
                  Ca #{shift.shift_id} · {shift.start_time}–{shift.end_time}
                </option>
              ))}
            </select>
          </label>
        )}
        {feedback && (
          <p
            role={feedback.ok ? 'status' : 'alert'}
            className={`mt-2 text-sm ${feedback.ok ? 'text-emerald-700' : 'text-rose-600'}`}
          >
            {feedback.message}
          </p>
        )}
      </div>
      <button
        type='button'
        onClick={handleAction}
        disabled={!canCheckIn || processing}
        className='btn-primary inline-flex items-center justify-center gap-2 disabled:cursor-not-allowed disabled:opacity-50'
      >
        {processing ? (
          'Đang xử lý...'
        ) : hasOpenSession ? (
          <>
            <LogOutIcon className='size-4' />
            Chấm công ra
          </>
        ) : (
          <>
            <LogInIcon className='size-4' />
            Chấm công vào
          </>
        )}
      </button>
    </section>
  )
}

export default CheckInButton
