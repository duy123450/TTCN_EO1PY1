import { useState } from 'react'

const statusLabels = {
  PENDING: 'Đang chờ',
  ACCEPTED: 'Đã hoàn tất',
  REJECTED: 'Đã từ chối',
  CANCELLED: 'Đã đóng',
}

const toInputTime = (value) =>
  typeof value === 'string' ? value.slice(0, 5) : ''

const formatTime = (value) => {
  const time = toInputTime(value)
  return time || '—'
}

const formatDate = (value) => {
  if (typeof value !== 'string') return '—'
  const [year, month, day] = value.split('-').map(Number)
  return new Intl.DateTimeFormat('vi-VN', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(year, month - 1, day))
}

const ShiftExchangeCard = ({
  exchange,
  actionPending,
  onVolunteer,
  onDecision,
}) => {
  const [volunteerFormOpen, setVolunteerFormOpen] = useState(false)
  const [startTime, setStartTime] = useState(exchange.requested_start_time)
  const [endTime, setEndTime] = useState(exchange.requested_end_time)
  const [formError, setFormError] = useState('')
  const hasReplacement = exchange.replacement_id != null
  const canVolunteer =
    exchange.status === 'PENDING' &&
    !hasReplacement &&
    !exchange.is_requester
  const canConfirm =
    exchange.status === 'PENDING' &&
    hasReplacement &&
    (exchange.is_requester || exchange.is_replacement)
  const hasConfirmed = exchange.is_requester
    ? exchange.requester_confirmed
    : exchange.is_replacement
      ? exchange.replacement_confirmed
      : false

  const submitVolunteer = async (event) => {
    event.preventDefault()
    if (!startTime || !endTime || endTime <= startTime) {
      setFormError('Vui lòng chọn khoảng thời gian hợp lệ.')
      return
    }
    const volunteered = await onVolunteer(exchange.switch_id, {
      start_time: startTime,
      end_time: endTime,
    })
    if (volunteered) setVolunteerFormOpen(false)
  }

  return (
    <article className='rounded-lg border border-border p-4'>
      <div className='flex flex-wrap items-start justify-between gap-3'>
        <div>
          <p className='font-medium text-text-primary'>
            {exchange.requester_name}
          </p>
          <p className='mt-1 text-sm text-text-secondary'>
            {formatDate(exchange.work_date)} ·{' '}
            {formatTime(exchange.requested_start_time)} –{' '}
            {formatTime(exchange.requested_end_time)}
          </p>
        </div>
        <span className='rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-text-secondary'>
          {statusLabels[exchange.status] ?? exchange.status}
        </span>
      </div>

      {hasReplacement && (
        <div className='mt-3 space-y-1 text-sm text-text-secondary'>
          <p>
            Người nhận thay: {exchange.replacement_name || 'Không xác định'}
          </p>
          <p>
            Khoảng nhận thay:{' '}
            {formatTime(exchange.replacement_start_time)} –{' '}
            {formatTime(exchange.replacement_end_time)}
          </p>
          <p>
            Người yêu cầu:{' '}
            {exchange.requester_confirmed ? 'Đã xác nhận' : 'Chưa xác nhận'}
            {' · '}
            Người nhận thay:{' '}
            {exchange.replacement_confirmed
              ? 'Đã xác nhận'
              : 'Chưa xác nhận'}
          </p>
        </div>
      )}

      {exchange.status === 'PENDING' && !hasReplacement && (
        <p className='mt-3 text-sm text-text-secondary'>
          {exchange.is_requester
            ? 'Đang chờ nhân viên khác đăng ký nhận thay.'
            : 'Yêu cầu đang tìm người nhận thay.'}
        </p>
      )}

      {canVolunteer && !volunteerFormOpen && (
        <button
          type='button'
          className='btn-secondary mt-3'
          onClick={() => setVolunteerFormOpen(true)}
          disabled={actionPending}
        >
          Đăng ký nhận thay
        </button>
      )}

      {canVolunteer && volunteerFormOpen && (
        <form className='mt-3 space-y-3' onSubmit={submitVolunteer}>
          <p className='text-sm text-text-secondary'>
            Có thể đăng ký toàn bộ hoặc một phần khoảng thời gian được đề nghị.
          </p>
          <div className='grid gap-3 sm:grid-cols-2'>
            <label className='block text-sm'>
              Bắt đầu
              <input
                className='mt-1 w-full'
                type='time'
                required
                min={toInputTime(exchange.requested_start_time)}
                max={toInputTime(exchange.requested_end_time)}
                value={startTime}
                onChange={(event) => setStartTime(event.target.value)}
              />
            </label>
            <label className='block text-sm'>
              Kết thúc
              <input
                className='mt-1 w-full'
                type='time'
                required
                min={toInputTime(exchange.requested_start_time)}
                max={toInputTime(exchange.requested_end_time)}
                value={endTime}
                onChange={(event) => setEndTime(event.target.value)}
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
              disabled={actionPending}
            >
              {actionPending ? 'Đang gửi...' : 'Gửi đăng ký'}
            </button>
            <button
              type='button'
              className='btn-secondary'
              onClick={() => setVolunteerFormOpen(false)}
              disabled={actionPending}
            >
              Hủy
            </button>
          </div>
        </form>
      )}

      {canConfirm && (
        <div className='mt-3 flex flex-wrap gap-2'>
          {hasConfirmed ? (
            <p role='status' className='text-sm text-text-secondary'>
              Bạn đã xác nhận. Đang chờ nhân viên còn lại.
            </p>
          ) : (
            <>
              <button
                type='button'
                className='btn-primary'
                onClick={() => onDecision(exchange.switch_id, 'CONFIRM')}
                disabled={actionPending}
              >
                Xác nhận đổi ca
              </button>
              <button
                type='button'
                className='btn-secondary'
                onClick={() => onDecision(exchange.switch_id, 'DECLINE')}
                disabled={actionPending}
              >
                Từ chối
              </button>
            </>
          )}
        </div>
      )}
    </article>
  )
}

const ShiftExchangePanel = ({
  exchanges,
  loading,
  error,
  actionError,
  actionPending,
  onVolunteer,
  onDecision,
}) => (
  <section className='card space-y-4 p-4 sm:p-6'>
    <div>
      <h2 className='font-semibold text-text-primary'>Trao đổi ca làm</h2>
      <p className='mt-1 text-sm text-text-secondary'>
        Xem yêu cầu trong tuần và xác nhận với nhân viên liên quan.
      </p>
    </div>

    {actionError && (
      <p role='alert' className='rounded-lg bg-rose-50 px-4 py-3 text-sm text-rose-700'>
        {actionError}
      </p>
    )}
    {error && (
      <p role='alert' className='rounded-lg bg-rose-50 px-4 py-3 text-sm text-rose-700'>
        {error}
      </p>
    )}
    {loading ? (
      <p role='status' className='py-6 text-center text-sm text-text-secondary'>
        Đang tải yêu cầu đổi ca...
      </p>
    ) : exchanges.length === 0 ? (
      <p className='py-6 text-center text-sm text-text-secondary'>
        Chưa có yêu cầu đổi ca trong tuần này.
      </p>
    ) : (
      <div className='space-y-3'>
        {exchanges.map((exchange) => (
          <ShiftExchangeCard
            key={exchange.switch_id}
            exchange={exchange}
            actionPending={actionPending}
            onVolunteer={onVolunteer}
            onDecision={onDecision}
          />
        ))}
      </div>
    )}
  </section>
)

export default ShiftExchangePanel
