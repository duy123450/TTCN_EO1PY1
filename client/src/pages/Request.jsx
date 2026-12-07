import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { PlusIcon } from 'lucide-react'
import { useOutletContext } from 'react-router-dom'
import api from '../api/axios'
import { useAuth } from '../context/AuthContext'
import ApplyRequestModal from '../components/leave/ApplyRequestModal'
import RequestHistory from '../components/leave/RequestHistory'
import { useAttendancePreview } from '../context/AttendancePreviewContext'
import { getStatusLabel, getUserFacingApiError } from '../utils/uiText'

const getApiErrorMessage = (error, fallback) =>
  getUserFacingApiError(error, fallback)

const Request = () => {
  const { role } = useOutletContext()
  const { user } = useAuth()
  const { requests } = useAttendancePreview()
  const [showModel, setShowModel] = useState(false)
  const [attendanceOptions, setAttendanceOptions] = useState([])
  const [correctionRequests, setCorrectionRequests] = useState([])
  const [loadingCorrections, setLoadingCorrections] = useState(true)
  const [correctionError, setCorrectionError] = useState('')
  const [correctionRefreshError, setCorrectionRefreshError] = useState('')
  const [correctionAuditError, setCorrectionAuditError] = useState('')
  const [correctionStatus, setCorrectionStatus] = useState('')
  const [correctionAudit, setCorrectionAudit] = useState([])
  const [leaveRequests, setLeaveRequests] = useState([])
  const [loadingLeaveRequests, setLoadingLeaveRequests] = useState(true)
  const [leaveError, setLeaveError] = useState('')
  const [overtimeRequests, setOvertimeRequests] = useState([])
  const [loadingOvertimeRequests, setLoadingOvertimeRequests] = useState(true)
  const [overtimeError, setOvertimeError] = useState('')
  const correctionLoadSequence = useRef(0)
  const correctionAuditLoadSequence = useRef(0)
  const componentMounted = useRef(false)
  const isManager = role === 'MANAGER'

  const loadCorrections = useCallback(async (status = '') => {
    const requestSequence = ++correctionLoadSequence.current
    setLoadingCorrections(true)
    setCorrectionError('')
    setCorrectionRefreshError('')
    try {
      const response = isManager
        ? await api.get('/attendance/corrections', {
            params: status ? { status } : {},
          })
        : await api.get('/attendance/corrections/me', {
            params: status ? { status } : {},
          })
      if (requestSequence !== correctionLoadSequence.current) return null
      if (!Array.isArray(response?.data?.data)) {
        throw new Error('The server returned invalid correction requests.')
      }
      setCorrectionRequests(response.data.data)
      return true
    } catch (error) {
      if (requestSequence !== correctionLoadSequence.current) return null
      setCorrectionError(
        getApiErrorMessage(error, 'Không thể tải yêu cầu điều chỉnh chấm công.'),
      )
      return false
    } finally {
      if (requestSequence === correctionLoadSequence.current) {
        setLoadingCorrections(false)
      }
    }
  }, [isManager])

  const loadLeaveRequests = useCallback(async (status = '') => {
    setLoadingLeaveRequests(true)
    setLeaveError('')
    try {
      const response = isManager
        ? await api.get('/leave-requests', {
            params: status ? { status } : {},
          })
        : await api.get('/leave-requests/me', {
            params: status ? { status } : {},
          })
      if (!Array.isArray(response?.data?.data)) {
        throw new Error('The server returned invalid leave requests.')
      }
      setLeaveRequests(response.data.data)
      return true
    } catch (error) {
      setLeaveError(
        getApiErrorMessage(error, 'Không thể tải yêu cầu nghỉ phép.'),
      )
      return false
    } finally {
      setLoadingLeaveRequests(false)
    }
  }, [isManager])

  const loadOvertimeRequests = useCallback(async (status = '') => {
    setLoadingOvertimeRequests(true)
    setOvertimeError('')
    try {
      const response = isManager
        ? await api.get('/overtime-requests', {
            params: status ? { status } : {},
          })
        : await api.get('/overtime-requests/me', {
            params: status ? { status } : {},
          })
      if (!Array.isArray(response?.data?.data)) {
        throw new Error('The server returned invalid overtime requests.')
      }
      setOvertimeRequests(response.data.data)
      return true
    } catch (error) {
      setOvertimeError(
        getApiErrorMessage(error, 'Không thể tải yêu cầu làm thêm giờ.'),
      )
      return false
    } finally {
      setLoadingOvertimeRequests(false)
    }
  }, [isManager])

  const loadCorrectionAudit = useCallback(async () => {
    if (!isManager || !componentMounted.current) return true
    const requestSequence = ++correctionAuditLoadSequence.current
    setCorrectionAuditError('')
    try {
      const response = await api.get('/attendance/corrections/audit')
      if (
        !componentMounted.current ||
        requestSequence !== correctionAuditLoadSequence.current
      ) return null
      if (!Array.isArray(response?.data?.data)) {
        throw new Error('The server returned invalid correction audit history.')
      }
      setCorrectionAudit(response.data.data)
      return true
    } catch (error) {
      if (
        !componentMounted.current ||
        requestSequence !== correctionAuditLoadSequence.current
      ) return null
      setCorrectionAuditError(
        getApiErrorMessage(error, 'Không thể tải lịch sử kiểm tra điều chỉnh chấm công.'),
      )
      return false
    }
  }, [isManager])

  useEffect(() => {
    componentMounted.current = true
    return () => {
      componentMounted.current = false
      correctionLoadSequence.current += 1
      correctionAuditLoadSequence.current += 1
    }
  }, [])

  useEffect(() => {
    if (!user || !role) return
    let active = true
    Promise.resolve().then(async () => {
      if (!active) return
      await Promise.all([
        loadCorrections(correctionStatus),
        loadLeaveRequests(correctionStatus),
        loadOvertimeRequests(correctionStatus),
      ])
      if (!active) return
      if (isManager) {
        await loadCorrectionAudit()
      }
      if (!active) return
      if (role === 'EMPLOYEE') {
        try {
          const attendanceResponse = await api.get('/attendance')
          if (active && Array.isArray(attendanceResponse?.data?.data)) {
            setAttendanceOptions(attendanceResponse.data.data)
          }
        } catch (error) {
          if (active) {
            setCorrectionError(
              getApiErrorMessage(error, 'Không thể tải bản ghi chấm công của bạn.'),
            )
          }
        }
      } else if (role === 'MANAGER') {
        setAttendanceOptions([])
      }
    })
    return () => {
      active = false
      correctionLoadSequence.current += 1
      correctionAuditLoadSequence.current += 1
    }
  }, [
    correctionStatus,
    isManager,
    loadCorrectionAudit,
    loadCorrections,
    loadLeaveRequests,
    loadOvertimeRequests,
    role,
    user,
  ])

  const previewRequests = useMemo(
    () => requests.filter(
      (request) =>
        request.request_type !== 'ATTENDANCE_CORRECTION' &&
        request.request_type !== 'LEAVE' &&
        request.request_type !== 'OVERTIME',
    ),
    [requests],
  )
  const visibleRequests = useMemo(
    () => [
      ...previewRequests,
      ...leaveRequests,
      ...overtimeRequests,
      ...correctionRequests,
    ],
    [leaveRequests, overtimeRequests, previewRequests, correctionRequests],
  )

  const handleSubmit = async (requestData, attendanceId) => {
    if (requestData.request_type === 'LEAVE') {
      let response
      try {
        response = await api.post('/leave-requests', {
          start_date: requestData.start_date,
          end_date: requestData.end_date,
          reason: requestData.reason,
        })
      } catch (error) {
        return {
          ok: false,
          message:
            getApiErrorMessage(error, 'Không thể gửi yêu cầu nghỉ phép.'),
        }
      }
      const createdRequest = response?.data?.data
      if (createdRequest?.request_id != null) {
        setLeaveRequests((currentRequests) => [
          { ...createdRequest, request_type: 'LEAVE' },
          ...currentRequests.filter(
            (request) =>
              request.request_type !== 'LEAVE' ||
              request.request_id !== createdRequest.request_id,
          ),
        ])
      }
      if (!(await loadLeaveRequests(correctionStatus))) {
        setLeaveError(
          'Đã gửi yêu cầu nghỉ phép nhưng không thể tải lại lịch sử yêu cầu.',
        )
      }
      return { ok: true }
    }

    if (requestData.request_type === 'OVERTIME') {
      let response
      try {
        response = await api.post('/overtime-requests', {
          start_time: requestData.start_time,
          end_time: requestData.end_time,
          reason: requestData.reason,
        })
      } catch (error) {
        return {
          ok: false,
          message:
            getApiErrorMessage(error, 'Không thể gửi yêu cầu làm thêm giờ.'),
        }
      }
      const createdRequest = response?.data?.data
      if (createdRequest?.request_id != null) {
        setOvertimeRequests((currentRequests) => [
          { ...createdRequest, request_type: 'OVERTIME' },
          ...currentRequests.filter(
            (request) =>
              request.request_type !== 'OVERTIME' ||
              request.request_id !== createdRequest.request_id,
          ),
        ])
      }
      if (!(await loadOvertimeRequests(correctionStatus))) {
        setOvertimeError(
          'Đã gửi yêu cầu làm thêm giờ nhưng không thể tải lại lịch sử yêu cầu.',
        )
      }
      return { ok: true }
    }

    if (requestData.request_type !== 'ATTENDANCE_CORRECTION') {
      return { ok: false, message: 'Không thể gửi loại yêu cầu này.' }
    }
    const body = {
      attendance_id: Number(attendanceId),
      reason: requestData.reason,
      ...(requestData.check_in
        ? { check_in: new Date(`${requestData.check_in}:00+07:00`).toISOString() }
        : {}),
      ...(requestData.check_out
        ? { check_out: new Date(`${requestData.check_out}:00+07:00`).toISOString() }
        : {}),
    }

    if (!body.check_in && !body.check_out) {
      return { ok: false, message: 'Vui lòng cung cấp ít nhất một thời điểm đề xuất.' }
    }
    let response
    try {
      response = await api.post('/attendance/corrections', body)
    } catch (error) {
      return {
        ok: false,
        message:
          getApiErrorMessage(error, 'Không thể gửi yêu cầu điều chỉnh chấm công.'),
      }
    }
    if (!componentMounted.current) return { ok: true }
    correctionLoadSequence.current += 1
    const createdRequest = response?.data?.data
    if (createdRequest?.request_id != null) {
      setCorrectionRequests((currentRequests) => [
        { ...createdRequest, request_type: 'ATTENDANCE_CORRECTION' },
        ...currentRequests.filter(
          (request) =>
            request.request_type !== 'ATTENDANCE_CORRECTION' ||
            request.request_id !== createdRequest.request_id,
        ),
      ])
    }
    if ((await loadCorrections(correctionStatus)) === false) {
      setCorrectionError('')
      setCorrectionRefreshError(
        'Đã gửi yêu cầu điều chỉnh nhưng không thể tải lại lịch sử yêu cầu.',
      )
    }
    return { ok: true }
  }

  const handleReview = async (
    requestId,
    requestType,
    status,
    rejectionReason = '',
    confirmedMinutes,
  ) => {
    if (requestType === 'LEAVE') {
      const action = status === 'APPROVED' ? 'approve' : 'reject'
      let response
      try {
        response = await api.post(
          `/leave-requests/${requestId}/${action}`,
          {},
        )
      } catch (error) {
        return {
          ok: false,
          message:
            getApiErrorMessage(error, 'Không thể xử lý yêu cầu nghỉ phép.'),
        }
      }
      const reviewedRequest = response?.data?.data
      setLeaveRequests((currentRequests) =>
        currentRequests.map((request) =>
          request.request_type === 'LEAVE' &&
          request.request_id === requestId
            ? {
                ...request,
                status: reviewedRequest?.status ?? status,
                reviewed_by:
                  reviewedRequest?.reviewed_by ??
                  user?.user_id ??
                  request.reviewed_by,
                ...(reviewedRequest?.reviewed_at
                  ? { reviewed_at: reviewedRequest.reviewed_at }
                  : {}),
              }
            : request,
        ),
      )
      if (!(await loadLeaveRequests(correctionStatus))) {
        setLeaveError(
          `Yêu cầu nghỉ phép ${getStatusLabel(status).toLowerCase()} thành công nhưng không thể tải lại lịch sử. Trạng thái hiển thị đã được cập nhật.`,
        )
      }
      return { ok: true }
    }
    if (requestType === 'OVERTIME') {
      const action = status === 'APPROVED' ? 'approve' : 'reject'
      let response
      try {
        response = await api.post(
          `/overtime-requests/${requestId}/${action}`,
          status === 'APPROVED'
            ? { confirmed_minutes: confirmedMinutes }
            : {},
        )
      } catch (error) {
        return {
          ok: false,
          message:
            getApiErrorMessage(error, 'Không thể xử lý yêu cầu làm thêm giờ.'),
        }
      }
      const reviewedRequest = response?.data?.data
      setOvertimeRequests((currentRequests) =>
        currentRequests.map((request) =>
          request.request_type === 'OVERTIME' &&
          request.request_id === requestId
            ? {
                ...request,
                status: reviewedRequest?.status ?? status,
                reviewed_by:
                  reviewedRequest?.reviewed_by ??
                  user?.user_id ??
                  request.reviewed_by,
                confirmed_minutes:
                  reviewedRequest?.confirmed_minutes ??
                  (status === 'APPROVED' ? confirmedMinutes : null),
                reviewed_at:
                  reviewedRequest?.reviewed_at ?? request.reviewed_at,
              }
            : request,
        ),
      )
      if (!(await loadOvertimeRequests(correctionStatus))) {
        setOvertimeError(
          `Yêu cầu làm thêm giờ ${getStatusLabel(status).toLowerCase()} thành công nhưng không thể tải lại lịch sử. Trạng thái hiển thị đã được cập nhật.`,
        )
      }
      return { ok: true }
    }
    if (requestType !== 'ATTENDANCE_CORRECTION') {
      return { ok: false, message: 'Không thể xử lý loại yêu cầu này.' }
    }

    const endpoint =
      status === 'APPROVED'
        ? `/attendance/corrections/${requestId}/approve`
        : `/attendance/corrections/${requestId}/reject`
    try {
      await api.post(endpoint, status === 'REJECTED'
        ? { reason: rejectionReason }
        : {})
    } catch (error) {
      return {
        ok: false,
        message:
          getApiErrorMessage(error, 'Không thể xử lý yêu cầu điều chỉnh chấm công.'),
      }
    }
    if (!componentMounted.current) return { ok: true }
    correctionLoadSequence.current += 1
    correctionAuditLoadSequence.current += 1
    setCorrectionRequests((currentRequests) =>
      currentRequests.map((request) =>
        request.request_type === 'ATTENDANCE_CORRECTION' &&
        request.request_id === requestId
          ? {
              ...request,
              status,
              reviewed_by: user?.user_id ?? request.reviewed_by,
              ...(status === 'REJECTED'
                ? { rejection_reason: rejectionReason }
                : {}),
            }
          : request,
      ),
    )
    if ((await loadCorrections(correctionStatus)) === false) {
      setCorrectionError('')
      setCorrectionRefreshError(
        `Yêu cầu điều chỉnh chấm công ${getStatusLabel(status).toLowerCase()} thành công nhưng không thể tải lại lịch sử. Trạng thái hiển thị đã được cập nhật.`,
      )
    }
    if (!componentMounted.current) return { ok: true }
    if (
      (await loadCorrectionAudit()) === false &&
      componentMounted.current
    ) {
      setCorrectionAuditError(
        'Đã xử lý yêu cầu điều chỉnh nhưng không thể tải lại lịch sử kiểm tra.',
      )
    }
    return { ok: true }
  }

  const requestErrors = [
    correctionError,
    correctionRefreshError,
    correctionAuditError,
    leaveError,
    overtimeError,
  ].filter(Boolean)

  if (role !== 'MANAGER' && role !== 'EMPLOYEE') {
    return (
      <p className='py-12 text-center text-text-secondary'>
        Yêu cầu không khả dụng cho vai trò này.
      </p>
    )
  }

  return (
    <div className='animate-fade-in space-y-6'>
      <header className='page-header'>
        <h1 className='page-title'>{isManager ? 'Yêu cầu' : 'Yêu cầu của tôi'}</h1>
        <p className='page-subtitle'>
          {isManager
            ? 'Xem xét yêu cầu của nhân viên.'
            : 'Gửi và theo dõi các yêu cầu của bạn.'}
        </p>
      </header>

      {requestErrors.map((error, index) => (
        <p
          key={`${index}-${error}`}
          role='alert'
          className='rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700'
        >
          {error}
        </p>
      ))}
      {requestErrors.length === 0 &&
        (loadingCorrections ||
          loadingLeaveRequests ||
          loadingOvertimeRequests) && (
          <p className='rounded-lg border border-gold/30 bg-gold-light/40 px-4 py-3 text-sm text-text-secondary'>
            {loadingLeaveRequests
              ? 'Đang tải lịch sử yêu cầu...'
              : 'Đang tải yêu cầu điều chỉnh chấm công...'}
          </p>
        )}

      {!isManager && (
        <div className='mb-6'>
          <button
            onClick={() => setShowModel(true)}
            className='btn-primary inline-flex items-center gap-2'
          >
            <PlusIcon className='size-4' />
            Tạo yêu cầu
          </button>
        </div>
      )}

      <RequestHistory
        requests={visibleRequests}
        isManager={isManager}
        onReview={handleReview}
        statusFilter={correctionStatus}
        onStatusFilter={setCorrectionStatus}
        correctionTargets={Object.fromEntries(
          correctionRequests.map((request) => [
            request.request_id,
            request.attendance_id,
          ]),
        )}
        correctionAudit={correctionAudit}
      />
      {!isManager && showModel && (
        <ApplyRequestModal
          open
          onClose={() => setShowModel(false)}
          onSubmit={handleSubmit}
          attendanceRecords={attendanceOptions}
        />
      )}
    </div>
  )
}

export default Request
