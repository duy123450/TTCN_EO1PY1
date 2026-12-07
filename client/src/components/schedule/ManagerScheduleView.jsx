import { useState } from 'react'
import { CalendarPlusIcon, PencilIcon, Trash2Icon } from 'lucide-react'
import ShiftEditor from './ShiftEditor'

const getMinutes = (time) => {
  if (typeof time !== 'string') return null
  const match = time.match(/^([01]\d|2[0-3]):([0-5]\d)/)
  return match ? Number(match[1]) * 60 + Number(match[2]) : null
}

const formatTime = (time) => {
  const minutes = getMinutes(time)
  if (minutes === null) return '—'
  const date = new Date(2000, 0, 1, Math.floor(minutes / 60), minutes % 60)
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

const ManagerScheduleView = ({
  employees,
  days,
  weekStart,
  weekEnd,
  shifts,
  availability,
  hasUnsavedChanges,
  hasDraftShifts,
  isPublished,
  isSaving,
  isPublishing,
  onAddShift,
  onUpdateShift,
  onDeleteShift,
  onSaveDraft,
  onPublish,
}) => {
  const [editing, setEditing] = useState(null)

  const getDayAvailability = (employeeId, dateKey) =>
    availability.filter(
      (record) =>
        record.employee_id === employeeId &&
        record.day_of_week >= 1 &&
        record.day_of_week <= 7 &&
        (() => {
          const [year, month, day] = record.week_start.split('-').map(Number)
          const date = new Date(year, month - 1, day)
          date.setDate(date.getDate() + record.day_of_week - 1)
          const recordDate = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
          return recordDate === dateKey
        })(),
    )

  const getAvailabilityLabel = (records) => {
    if (records.length === 0) return 'Chưa đăng ký'
    if (records.some((record) => record.is_off)) return 'Nghỉ'
    const intervals = records.filter(
      (record) => record.start_time && record.end_time,
    )
    if (intervals.length === 0) return 'Chưa đăng ký'
    return intervals
      .map(
        (record) =>
          `${formatTime(record.start_time)}–${formatTime(record.end_time)}`,
      )
      .join(', ')
  }

  const getShiftWarnings = (shift) => {
    const warnings = []
    const shiftStart = getMinutes(shift.start_time)
    const shiftEnd = getMinutes(shift.end_time)
    if (shiftStart === null || shiftEnd === null || shiftEnd <= shiftStart) {
      warnings.push('Ca làm có khoảng thời gian không hợp lệ.')
    }

    const overlaps = shifts.some((otherShift) => {
      if (
        otherShift.shift_id === shift.shift_id ||
        otherShift.employee_id !== shift.employee_id ||
        otherShift.work_date !== shift.work_date
      ) {
        return false
      }

      const otherStart = getMinutes(otherShift.start_time)
      const otherEnd = getMinutes(otherShift.end_time)
      return (
        shiftStart !== null &&
        shiftEnd !== null &&
        otherStart !== null &&
        otherEnd !== null &&
        shiftStart < otherEnd &&
        shiftEnd > otherStart
      )
    })
    if (overlaps) {
      warnings.push('Ca làm bị trùng với ca khác đã phân cho nhân viên này.')
    }

    const records = getDayAvailability(shift.employee_id, shift.work_date)
    if (records.length === 0) {
      return [...warnings, 'Nhân viên chưa đăng ký thời gian có thể làm trong ngày này.']
    }
    if (records.some((record) => record.is_off)) {
      return [...warnings, 'Nhân viên đã đánh dấu ngày này là ngày nghỉ.']
    }

    const fitsInterval = records.some((record) => {
      const availableStart = getMinutes(record.start_time)
      const availableEnd = getMinutes(record.end_time)
      return (
        shiftStart !== null &&
        shiftEnd !== null &&
        availableStart !== null &&
        availableEnd !== null &&
        shiftStart >= availableStart &&
        shiftEnd <= availableEnd
      )
    })
    if (!fitsInterval) {
      warnings.push('Ca làm nằm ngoài khung giờ nhân viên đã đăng ký.')
    }
    return warnings
  }

  const saveEditedShift = (values) => {
    if (editing.shift) {
      onUpdateShift(editing.shift.shift_id, values)
    } else {
      onAddShift(values)
    }
    setEditing(null)
  }

  return (
    <div className='space-y-5'>
      <section className='card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between'>
        <div>
          <p className='font-semibold text-text-primary'>
            {hasUnsavedChanges
              ? 'Có thay đổi chưa lưu'
              : hasDraftShifts
                ? 'Đã lưu bản nháp'
                : isPublished
                  ? 'Lịch đã công bố'
                  : 'Bản nháp chưa được lưu'}
          </p>
          <p className='mt-1 text-sm text-text-secondary'>
            {hasUnsavedChanges
              ? 'Các thay đổi chưa được lưu vào bản nháp.'
              : hasDraftShifts
                ? 'Ca làm nháp đã được lưu, nhưng nhân viên chưa thể xem cho đến khi lịch được công bố.'
                : isPublished
                  ? 'Nhân viên có thể xem lịch này. Thay đổi đối với ca đã công bố sẽ có hiệu lực ngay.'
                  : 'Nhân viên chưa thể xem lịch cho đến khi được công bố. Bạn cũng có thể công bố tuần không có ca làm.'}
          </p>
          {hasUnsavedChanges && (
            <p className='mt-1 text-xs text-amber-700'>
              Hãy lưu bản nháp trước khi công bố thay đổi.
            </p>
          )}
        </div>
        <div className='flex flex-wrap gap-2'>
          <button
            type='button'
            onClick={onSaveDraft}
            disabled={!hasUnsavedChanges || isSaving || isPublishing}
            className='btn-secondary'
          >
            {isSaving ? 'Đang lưu…' : 'Lưu bản nháp'}
          </button>
          <button
            type='button'
            onClick={onPublish}
            disabled={hasUnsavedChanges || isSaving || isPublishing}
            className='btn-primary'
          >
            {isPublishing ? 'Đang công bố…' : 'Công bố lịch'}
          </button>
        </div>
      </section>

      <section className='space-y-4'>
        {days.map((day) => {
          const dayShifts = shifts
            .filter((shift) => shift.work_date === day.dateKey)
            .sort((a, b) => a.start_time.localeCompare(b.start_time))

          return (
            <article key={day.dateKey} className='card overflow-hidden'>
              <div className='flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-4 sm:px-5'>
                <div>
                  <h2 className='font-semibold text-text-primary'>
                    {day.dayName}
                  </h2>
                  <p className='text-sm text-text-secondary'>
                    {formatDate(day.date)}
                  </p>
                </div>
                <button
                  type='button'
                  onClick={() => setEditing({ dateKey: day.dateKey, shift: null })}
                  disabled={isSaving || isPublishing}
                  className='btn-secondary'
                >
                  <CalendarPlusIcon className='size-4' />
                  Thêm ca làm
                </button>
              </div>

              <div className='space-y-3 p-4 sm:p-5'>
                {dayShifts.length > 0 ? (
                  <div className='space-y-2'>
                    {dayShifts.map((shift) => {
                      const employee = employees.find(
                        (record) =>
                          record.employee_id === shift.employee_id,
                      )
                      const warnings = getShiftWarnings(shift)

                      return (
                        <div
                          key={shift.shift_id}
                          className='rounded-lg border border-border p-3 sm:flex sm:items-start sm:justify-between sm:gap-4'
                        >
                          <div>
                            <p className='font-medium text-text-primary'>
                              {employee?.full_name ?? 'Không tìm thấy nhân viên'}
                            </p>
                            <span
                              className={`mt-1 inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
                                shift.shift_status === 'DRAFT'
                                  ? 'bg-amber-50 text-amber-800'
                                  : 'bg-emerald-50 text-emerald-800'
                              }`}
                            >
                              {shift.shift_status === 'DRAFT'
                                ? 'Bản nháp'
                                : 'Đã công bố'}
                            </span>
                            <p className='mt-1 text-sm text-text-secondary'>
                              {formatTime(shift.start_time)} –{' '}
                              {formatTime(shift.end_time)}
                            </p>
                            {warnings.map((warning) => (
                              <p
                                key={warning}
                                className='mt-2 rounded-md bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800'
                              >
                                {warning}
                              </p>
                            ))}
                          </div>
                          <div className='mt-3 flex gap-2 sm:mt-0'>
                            <button
                              type='button'
                              onClick={() => setEditing({ dateKey: day.dateKey, shift })}
                              disabled={isSaving || isPublishing}
                              aria-label={`Chỉnh sửa ca làm của ${employee?.full_name ?? 'nhân viên'}`}
                              className='rounded-lg border border-border p-2 text-text-secondary hover:bg-background'
                            >
                              <PencilIcon className='size-4' />
                            </button>
                            <button
                              type='button'
                              onClick={() => onDeleteShift(shift.shift_id)}
                              disabled={isSaving || isPublishing}
                              aria-label={`Xóa ca làm của ${employee?.full_name ?? 'nhân viên'}`}
                              className='rounded-lg border border-border p-2 text-rose-700 hover:bg-rose-50'
                            >
                              <Trash2Icon className='size-4' />
                            </button>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                ) : (
                  <p className='rounded-lg bg-background px-4 py-3 text-sm text-text-secondary'>
                    Chưa có ca làm được phân công.
                  </p>
                )}

                <details className='rounded-lg border border-border'>
                  <summary className='cursor-pointer px-4 py-3 text-sm font-medium text-text-primary'>
                    Tham khảo thời gian có thể làm
                  </summary>
                  <div className='grid gap-2 border-t border-border p-3 sm:grid-cols-2 lg:grid-cols-3'>
                    {employees.map((employee) => {
                      const records = getDayAvailability(
                        employee.employee_id,
                        day.dateKey,
                      )
                      const label = getAvailabilityLabel(records)
                      const isMissing = label === 'Chưa đăng ký'
                      const isOff = label === 'Nghỉ'

                      return (
                        <div
                          key={employee.employee_id}
                          className={`rounded-md px-3 py-2 text-xs ${isOff ? 'bg-slate-100 text-text-secondary' : isMissing ? 'bg-amber-50 text-amber-800' : 'bg-emerald-50 text-emerald-800'}`}
                        >
                          <span className='font-medium'>
                            {employee.full_name}:{' '}
                          </span>
                          {label}
                        </div>
                      )
                    })}
                  </div>
                </details>
              </div>
            </article>
          )
        })}
      </section>

      {editing && (
        <ShiftEditor
          key={editing.shift?.shift_id ?? `${editing.dateKey}-new`}
          employees={employees}
          shift={editing.shift}
          initialDate={editing.dateKey}
          weekStart={weekStart}
          weekEnd={weekEnd}
          existingShifts={shifts}
          disabled={isSaving || isPublishing}
          onSave={saveEditedShift}
          onCancel={() => setEditing(null)}
        />
      )}
    </div>
  )
}

export default ManagerScheduleView
