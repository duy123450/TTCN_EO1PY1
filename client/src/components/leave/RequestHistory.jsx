import { useRef, useState } from 'react'
import { Check, X } from 'lucide-react'
import {
  getOvertimeDurationMinutes,
  toVietnamDateTimeLocal,
} from '../../utils/overtime-time'

const requestTypeLabels = {
  LEAVE: 'Leave',
  OVERTIME: 'Overtime',
  ATTENDANCE_CORRECTION: 'Attendance correction',
}

const formatDateTime = (value) => {
  if (typeof value !== 'string' || value.trim() === '') return '—'
  const raw = value.trim()
  const timezoneAware = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw)
  const isUtcMysqlDateTime =
    /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(?::\d{2})?$/.test(raw)
  const parseValue = timezoneAware
    ? raw
    : isUtcMysqlDateTime
      ? raw.replace(' ', 'T') + 'Z'
      : raw
  const parsed = new Date(parseValue)
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toLocaleString('en-US', {
      timeZone: 'Asia/Ho_Chi_Minh',
      dateStyle: 'medium',
      timeStyle: 'short',
    })
  }
  const match = value.match(
    /^(\d{4})-(\d{2})-(\d{2})[ T]([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/,
  )
  if (!match) return '—'
  const [, yearText, monthText, dayText, hourText, minuteText, secondText] =
    match
  const year = Number(yearText)
  const month = Number(monthText)
  const day = Number(dayText)
  const date = new Date(year, month - 1, day)
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return '—'
  }
  date.setHours(Number(hourText), Number(minuteText), Number(secondText ?? 0), 0)

  return date.toLocaleString('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
}

const formatDate = (value) => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return '—'
  }
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return '—'
  }
  return date.toLocaleDateString('en-US', {
    timeZone: 'UTC',
    dateStyle: 'medium',
  })
}

const parseAuditJson = (value) => {
  if (!value) return null
  if (typeof value === 'object') return value
  if (typeof value !== 'string') return null
  try {
    return JSON.parse(value)
  } catch {
    return null
  }
}

const RequestHistory = ({
  requests,
  employees = [],
  users = [],
  isManager,
  onReview,
  statusFilter = '',
  onStatusFilter,
  correctionTargets = {},
  correctionAudit = [],
}) => {
  const [pendingReview, setPendingReview] = useState(null)
  const [isProcessing, setIsProcessing] = useState(false)
  const [reviewError, setReviewError] = useState('')
  const [rejectionReason, setRejectionReason] = useState('')
  const [confirmedMinutes, setConfirmedMinutes] = useState('')
  const activeReviewRef = useRef(null)
  const processingRef = useRef(false)
  const hasLeaveRequests = requests.some(
    (request) => request.request_type === 'LEAVE',
  )
  const hasCorrectionRequests = requests.some(
    (request) => request.request_type === 'ATTENDANCE_CORRECTION',
  )
  const hasOvertimeRequests = requests.some(
    (request) => request.request_type === 'OVERTIME',
  )
  const emptyRowColumnCount =
    1 +
    Number(isManager) +
    Number(hasOvertimeRequests) +
    Number(hasCorrectionRequests) +
    Number(isManager && hasCorrectionRequests) * 2 +
    2 +
    4 +
    Number(isManager) * 2
  const startColumnTitle = hasLeaveRequests
    ? hasCorrectionRequests
      ? 'Start date / proposed check-in'
      : hasOvertimeRequests
        ? 'Start date / overtime start'
        : 'Start date'
    : hasOvertimeRequests
      ? 'Overtime start'
      : 'Proposed check-in'
  const endColumnTitle = hasLeaveRequests
    ? hasCorrectionRequests
      ? 'End date / proposed check-out'
      : hasOvertimeRequests
        ? 'End date / overtime end'
        : 'End date'
    : hasOvertimeRequests
      ? 'Overtime end'
      : 'Proposed check-out'

  const confirmReview = async () => {
    const review = activeReviewRef.current
    if (!review || processingRef.current) return

    processingRef.current = true
    setIsProcessing(true)
    let result
    try {
        result = await onReview(
          review.requestId,
          review.requestType,
          review.status,
          rejectionReason,
          review.requestType === 'OVERTIME' &&
            review.status === 'APPROVED'
            ? Number(confirmedMinutes)
            : undefined,
        )
    } catch (error) {
      result = {
        ok: false,
        message: error?.message || 'The request could not be reviewed.',
      }
    } finally {
      processingRef.current = false
      setIsProcessing(false)
    }
    if (!result?.ok) {
      setReviewError(result?.message ?? 'The request could not be reviewed.')
      return
    }
    activeReviewRef.current = null
    setPendingReview(null)
    setReviewError('')
    setRejectionReason('')
    setConfirmedMinutes('')
  }

  const closeReview = () => {
    activeReviewRef.current = null
    processingRef.current = false
    setIsProcessing(false)
    setPendingReview(null)
    setReviewError('')
    setRejectionReason('')
    setConfirmedMinutes('')
  }

  const openReview = (request, status) => {
    if (processingRef.current) return
    const submittedDurationMinutes =
      request.request_type === 'OVERTIME'
        ? getOvertimeDurationMinutes(
            toVietnamDateTimeLocal(request.start_time),
            toVietnamDateTimeLocal(request.end_time),
          )
        : null
    const review = {
      requestId: request.request_id,
      requestType: request.request_type,
      status,
      submittedDurationMinutes,
    }
    activeReviewRef.current = review
    setIsProcessing(false)
    setReviewError('')
    setRejectionReason('')
    setConfirmedMinutes(
      request.request_type === 'OVERTIME' && status === 'APPROVED'
        ? String(submittedDurationMinutes)
        : '',
    )
    setPendingReview(review)
  }
  const overtimeMinutesValid =
    Number.isInteger(Number(confirmedMinutes)) &&
    Number(confirmedMinutes) >= 1 &&
    Number(confirmedMinutes) <=
      (pendingReview?.submittedDurationMinutes ?? 0)
  const rejectionReasonRequired =
    pendingReview?.requestType === 'ATTENDANCE_CORRECTION' &&
    pendingReview.status === 'REJECTED'

  return (
    <>
      {isManager && onStatusFilter && (
        <section className='card flex items-center justify-between p-4'>
          <label className='flex items-center gap-2 text-sm text-text-secondary'>
            Status
            <select
              value={statusFilter}
              onChange={(event) => onStatusFilter(event.target.value)}
            >
              <option value=''>All</option>
              <option value='PENDING'>Pending</option>
              <option value='APPROVED'>Approved</option>
              <option value='REJECTED'>Rejected</option>
            </select>
          </label>
          <p className='text-sm text-text-secondary'>
            {requests.length} request{requests.length === 1 ? '' : 's'}
          </p>
        </section>
      )}
      <div className='card overflow-hidden'>
        <div className='overflow-x-auto'>
          <table className='table-modern'>
            <thead>
              <tr>
                {isManager && <th>Employee</th>}
                <th>Type</th>
                {hasCorrectionRequests && <th>Attendance record</th>}
                {isManager && hasCorrectionRequests && <th>Original check-in</th>}
                {isManager && hasCorrectionRequests && <th>Original check-out</th>}
                <th>{startColumnTitle}</th>
                <th>{endColumnTitle}</th>
                {hasOvertimeRequests && <th>Confirmed minutes</th>}
                <th>Reason</th>
                <th>Status</th>
                <th>Reviewed by</th>
                <th>Reviewed at</th>
                {isManager && <th>Rejection reason</th>}
                {isManager && <th className='text-center'>Action</th>}
              </tr>
            </thead>
            <tbody>
              {requests.length === 0 ? (
                <tr>
                  <td
                    colSpan={emptyRowColumnCount}
                    className='text-center py-12 text-slate-400'
                  >
                    No requests found
                  </td>
                </tr>
              ) : (
                requests.map((request) => {
                  const reviewer = users.find(
                    (user) => user.user_id === request.reviewed_by,
                  )
                  const employeeName =
                    request.employee_name ??
                    employees.find(
                      (employee) =>
                        employee.employee_id === request.employee_id,
                    )?.full_name
                  const reviewerName =
                    request.reviewer_name ?? reviewer?.username

                  return (
                    <tr key={`${request.request_type}:${request.request_id}`}>
                      {isManager && (
                        <td className='text-slate-900'>
                          {employeeName ?? '—'}
                        </td>
                      )}
                      <td>
                        <span className='badge bg-slate-100 text-slate-600'>
                          {requestTypeLabels[request.request_type] ??
                            request.request_type}
                        </span>
                      </td>
                      {hasCorrectionRequests && (
                        <td className='text-xs text-slate-500'>
                          {request.request_type !== 'ATTENDANCE_CORRECTION'
                            ? '—'
                            : correctionTargets[request.request_id] != null
                              ? `Attendance #${correctionTargets[request.request_id]}`
                              : 'Not linked'}
                        </td>
                      )}
                      {isManager && hasCorrectionRequests && (
                        <td className='whitespace-nowrap text-xs text-slate-500'>
                          {request.request_type === 'ATTENDANCE_CORRECTION'
                            ? formatDateTime(request.original_check_in)
                            : '—'}
                        </td>
                      )}
                      {isManager && hasCorrectionRequests && (
                        <td className='whitespace-nowrap text-xs text-slate-500'>
                          {request.request_type === 'ATTENDANCE_CORRECTION'
                            ? formatDateTime(request.original_check_out)
                            : '—'}
                        </td>
                      )}
                      <td className='text-xs text-slate-500'>
                        {request.request_type === 'ATTENDANCE_CORRECTION'
                          ? `Proposed: ${request.proposed_check_in
                              ? formatDateTime(request.proposed_check_in)
                              : 'unchanged'}`
                          : request.request_type === 'LEAVE'
                            ? formatDate(request.start_date)
                            : formatDateTime(request.start_time)}
                      </td>
                      <td className='text-xs text-slate-500'>
                        {request.request_type === 'ATTENDANCE_CORRECTION'
                          ? `Proposed: ${request.proposed_check_out
                              ? formatDateTime(request.proposed_check_out)
                              : 'unchanged'}`
                          : request.request_type === 'LEAVE'
                            ? formatDate(request.end_date)
                            : formatDateTime(request.end_time)}
                      </td>
                      {hasOvertimeRequests && (
                        <td className='text-xs text-slate-500'>
                          {request.request_type === 'OVERTIME' &&
                          request.confirmed_minutes != null
                            ? request.confirmed_minutes
                            : '—'}
                        </td>
                      )}
                      <td
                        className='max-w-xs truncate text-slate-500'
                        title={request.reason}
                      >
                        {request.reason}
                      </td>
                      <td>
                        <span
                          className={`badge ${request.status === 'APPROVED' ? 'badge-success' : request.status === 'REJECTED' ? 'badge-danger' : 'badge-warning'}`}
                        >
                          {request.status}
                        </span>
                      </td>
                      <td className='text-xs text-slate-500'>
                        {reviewerName ?? request.reviewed_by ?? '—'}
                      </td>
                      <td className='text-xs text-slate-500'>
                        {formatDateTime(request.reviewed_at)}
                      </td>
                      {isManager && (
                        <td className='max-w-xs text-xs text-slate-500'>
                          {request.status === 'REJECTED'
                            ? request.rejection_reason ?? '—'
                            : '—'}
                        </td>
                      )}
                      {isManager && (
                        <td>
                          {request.status === 'PENDING' && (
                            <div className='flex justify-center gap-2'>
                              <button
                                type='button'
                                aria-label={`Approve request ${request.request_id}`}
                                onClick={() => openReview(request, 'APPROVED')}
                                disabled={isProcessing || request.is_self_review}
                                title={request.is_self_review ? 'Another manager must review this request' : undefined}
                                className='p-1.5 rounded-md bg-emerald-50 text-emerald-600 hover:bg-emerald-100 transition-colors'
                              >
                                <Check className='w-4 h-4' />
                              </button>
                              <button
                                type='button'
                                aria-label={`Reject request ${request.request_id}`}
                                onClick={() => openReview(request, 'REJECTED')}
                                disabled={isProcessing || request.is_self_review}
                                title={request.is_self_review ? 'Another manager must review this request' : undefined}
                                className='p-1.5 rounded-md bg-rose-50 text-rose-600 hover:bg-rose-100 transition-colors'
                              >
                                <X className='w-4 h-4' />
                              </button>
                            </div>
                          )}
                        </td>
                      )}
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {pendingReview && (
        <div
          className='fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm'
          onClick={closeReview}
        >
          <section
            role='alertdialog'
            aria-modal='true'
            aria-labelledby='review-confirmation-title'
            className='w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl'
            onClick={(event) => event.stopPropagation()}
          >
            <h2
              id='review-confirmation-title'
              className='text-lg font-semibold text-slate-900'
            >
              Confirm {pendingReview.status === 'APPROVED' ? 'approval' : 'rejection'}
            </h2>
            <p className='mt-2 text-sm text-slate-500'>
              Are you sure you want to{' '}
              {pendingReview.status === 'APPROVED' ? 'approve' : 'reject'} this
              request?
            </p>
            {pendingReview.requestType === 'OVERTIME' &&
              pendingReview.status === 'APPROVED' && (
                <label className='mt-4 block text-sm font-medium text-slate-700'>
                  Confirmed actual overtime minutes (up to{' '}
                  {pendingReview.submittedDurationMinutes})
                  <input
                    className='mt-2 w-full'
                    type='number'
                    min='1'
                    max={pendingReview.submittedDurationMinutes}
                    step='1'
                    required
                    value={confirmedMinutes}
                    onChange={(event) =>
                      setConfirmedMinutes(event.target.value)
                    }
                    aria-label='Confirmed actual overtime minutes'
                  />
                </label>
              )}
            {reviewError && (
              <p role='alert' className='mt-3 text-sm text-rose-600'>
                {reviewError}
              </p>
            )}
            {rejectionReasonRequired && (
              <label className='mt-4 block text-sm font-medium text-slate-700'>
                Rejection reason
                <textarea
                  className='mt-2 w-full resize-none'
                  rows={3}
                  required
                  value={rejectionReason}
                  onChange={(event) => setRejectionReason(event.target.value)}
                />
              </label>
            )}
            <div className='mt-6 flex justify-end gap-3'>
              <button
                type='button'
                onClick={closeReview}
                disabled={isProcessing}
                className='btn-secondary'
              >
                Cancel
              </button>
              <button
                type='button'
                onClick={confirmReview}
                disabled={
                  isProcessing ||
                  (rejectionReasonRequired &&
                    rejectionReason.trim() === '') ||
                  (pendingReview.requestType === 'OVERTIME' &&
                    pendingReview.status === 'APPROVED' &&
                    !overtimeMinutesValid)
                }
                className={
                  pendingReview.status === 'APPROVED'
                    ? 'btn-primary'
                    : 'rounded-lg bg-rose-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-rose-700'
                }
              >
                Confirm {pendingReview.status === 'APPROVED' ? 'approval' : 'rejection'}
              </button>
            </div>
          </section>
        </div>
      )}

      {correctionAudit.length > 0 && (
        <section className='card overflow-hidden'>
          <div className='border-b border-border px-4 py-4 sm:px-6'>
            <h2 className='font-semibold text-text-primary'>
              Persistent attendance correction audit
            </h2>
          </div>
          <ul className='divide-y divide-border'>
            {correctionAudit.map((entry) => {
              const oldValue =
                parseAuditJson(entry.old_value) ??
                entry.original_values ??
                {}
              const newValue =
                parseAuditJson(entry.new_value) ??
                entry.updated_values ??
                {}
              const reviewer =
                entry.reviewer_name ??
                users.find((user) => user.user_id === entry.reviewed_by)?.username ??
                entry.reviewed_by ??
                entry.user_id ??
                '—'
              const requestId = oldValue.request_id ?? newValue.request_id ?? '—'
              const attendanceId =
                entry.entity_id ??
                entry.attendance_id ??
                '—'
              const employeeName =
                entry.employee_name ??
                (oldValue.employee_id != null
                  ? `Employee #${oldValue.employee_id}`
                  : '—')
              const reason =
                entry.action?.endsWith('REJECTED')
                  ? newValue.rejection_reason ?? newValue.reason
                  : newValue.reason
              const timestamp = entry.created_at ?? entry.reviewed_at
              return (
                <li
                  key={entry.log_id ?? `${requestId}-${attendanceId}`}
                  className='space-y-1 px-4 py-4 text-sm sm:px-6'
                >
                  <p className='font-medium text-text-primary'>
                    Attendance #{attendanceId} · Request #{requestId}
                  </p>
                  <p className='text-text-secondary'>
                    Employee: {employeeName}
                  </p>
                  <p className='text-text-secondary'>
                    Original: {formatDateTime(oldValue.check_in ?? oldValue.attendance?.check_in)} –{' '}
                    {formatDateTime(oldValue.check_out ?? oldValue.attendance?.check_out)}
                  </p>
                  {entry.action === 'ATTENDANCE_CORRECTION_APPROVED' && (
                    <p className='text-text-secondary'>
                      Corrected: {formatDateTime(newValue.check_in)} –{' '}
                      {formatDateTime(newValue.check_out)}
                    </p>
                  )}
                  <p className='text-text-secondary'>
                    Action: {entry.action ?? '—'}
                  </p>
                  <p className='text-text-secondary'>
                    Reviewed by {reviewer} at {formatDateTime(timestamp)}
                  </p>
                  <p className='text-text-secondary'>
                    Reason: {reason ?? '—'}
                  </p>
                </li>
              )
            })}
          </ul>
        </section>
      )}
    </>
  )
}

export default RequestHistory
