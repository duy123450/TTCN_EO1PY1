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
  { value: 'LEAVE', label: 'Nghỉ phép' },
  { value: 'OVERTIME', label: 'Làm thêm giờ' },
  { value: 'ATTENDANCE_CORRECTION', label: 'Điều chỉnh chấm công' },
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

  return date.toLocaleString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    dateStyle: 'medium',
    timeStyle: 'short',
  })
}

const formatAttendanceOption = (record) => {
  const checkIn = formatAttendanceTimestamp(
    record.check_in,
    'Chưa có giờ vào',
  )
  const checkOut = formatAttendanceTimestamp(
    record.check_out,
    'Chưa có giờ ra',
  )
  return `Chấm công #${record.attendance_id} · ${checkIn} – ${checkOut}`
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
        setSubmitError(result?.message ?? 'Không thể gửi yêu cầu.')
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
        setSubmitError(result?.message ?? 'Không thể gửi yêu cầu.')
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
        setSubmitError('Vui lòng chọn bản ghi chấm công cần điều chỉnh.')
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
        setSubmitError(result?.message ?? 'Không thể gửi yêu cầu.')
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
              {overtimeOnly ? 'Xem lại thời gian làm thêm đề xuất' : 'Gửi yêu cầu'}
            </h2>
            <p className='mt-0.5 text-sm text-slate-400'>
              {overtimeOnly
                ? 'Xem lại hoặc điều chỉnh khoảng thời gian trước khi gửi quản lý phê duyệt.'
                : 'Gửi yêu cầu để được phê duyệt'}
            </p>
          </div>
          <button
            type='button'
            onClick={onClose}
            className='rounded-lg p-2 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600'
            aria-label='Đóng biểu mẫu yêu cầu'
          >
            <X className='h-5 w-5' />
          </button>
        </div>

        <form onSubmit={handleSubmit} className='space-y-5 p-6'>
          {!overtimeOnly && (
            <div>
              <label className='mb-2 flex items-center gap-2 text-sm font-medium text-slate-700'>
                <FileText className='h-4 w-4 text-slate-400' /> Loại yêu cầu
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
                Bản ghi chấm công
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
                  <option value=''>Chọn bản ghi</option>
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
                  Không có bản ghi chấm công nào để điều chỉnh.
                </p>
              )}
            </div>
          )}

          {form.request_type === 'ATTENDANCE_CORRECTION' ? (
            <div>
              <label className='mb-2 flex items-center gap-2 text-sm font-medium text-slate-700'>
                <CalendarDays className='h-4 w-4 text-slate-400' />
                Thời gian chấm công đề xuất
              </label>
              <div className='grid grid-cols-2 gap-4'>
                <div>
                  <span className='mb-1 block text-xs text-slate-400'>Giờ vào</span>
                  <input
                    type='datetime-local'
                    name='proposed_check_in'
                    value={form.proposed_check_in}
                    onChange={updateField}
                  />
                </div>
                <div>
                  <span className='mb-1 block text-xs text-slate-400'>Giờ ra</span>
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
                  Vui lòng nhập ít nhất một thời điểm chấm công vào hoặc ra đề xuất.
                </p>
              )}
            </div>
          ) : form.request_type === 'LEAVE' ? (
            <div>
              <label className='mb-2 flex items-center gap-2 text-sm font-medium text-slate-700'>
                <CalendarDays className='h-4 w-4 text-slate-400' /> Thời gian nghỉ phép
              </label>
              <div className='grid grid-cols-2 gap-4'>
                <label className='text-xs text-slate-500'>
                  Ngày bắt đầu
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
                  Ngày kết thúc (bao gồm ngày này)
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
                  Vui lòng chọn ngày hợp lệ và bảo đảm ngày kết thúc không trước
                  ngày bắt đầu.
                </p>
              )}
            </div>
          ) : (
            <div>
              <label className='mb-2 flex items-center gap-2 text-sm font-medium text-slate-700'>
                <CalendarDays className='h-4 w-4 text-slate-400' /> Khoảng thời gian
              </label>
              <div className='grid grid-cols-2 gap-4'>
                <div>
                  <span className='mb-1 block text-xs text-slate-400'>Từ</span>
                  <input
                    type='datetime-local'
                    name='start_time'
                    value={form.start_time}
                    onChange={updateField}
                    required
                  />
                </div>
                <div>
                  <span className='mb-1 block text-xs text-slate-400'>Đến</span>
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
                  Vui lòng nhập thời gian hợp lệ theo giờ Việt Nam; thời điểm kết
                  thúc phải sau thời điểm bắt đầu. Có thể đăng ký khung giờ qua đêm.
                </p>
              )}
            </div>
          )}

          <div>
            <label className='mb-2 flex items-center gap-2 text-sm font-medium text-slate-700'>
              Lý do
            </label>
            <textarea
              name='reason'
              value={form.reason}
              onChange={updateField}
              required
              rows={3}
              className='resize-none'
              placeholder='Mô tả ngắn gọn yêu cầu của bạn...'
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
              Hủy
            </button>
            <button
              type='submit'
              className='btn-primary flex flex-1 items-center justify-center gap-2'
            >
              <Send className='h-4 w-4' />
              Gửi yêu cầu
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

export default ApplyRequestModal