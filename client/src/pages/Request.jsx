import { useCallback, useEffect, useMemo, useState } from 'react'
import { PlusIcon } from 'lucide-react'
import { useOutletContext } from 'react-router-dom'
import api from '../api/axios'
import { useAuth } from '../context/AuthContext'
import ApplyRequestModal from '../components/leave/ApplyRequestModal'
import RequestHistory from '../components/leave/RequestHistory'
import { useAttendancePreview } from '../context/AttendancePreviewContext'

const Request = () => {
  const { role } = useOutletContext()
  const { user } = useAuth()
  const {
    attendanceRecords,
    requests,
    reviewRequest,
    submitRequest,
  } = useAttendancePreview()
  const [showModel, setShowModel] = useState(false)
  const [attendanceOptions, setAttendanceOptions] = useState([])
  const [correctionRequests, setCorrectionRequests] = useState([])
  const [loadingCorrections, setLoadingCorrections] = useState(true)
  const [correctionError, setCorrectionError] = useState('')
  const [correctionStatus, setCorrectionStatus] = useState('')
  const [correctionAudit, setCorrectionAudit] = useState([])
  const isManager = role === 'MANAGER'

  const loadCorrections = useCallback(async (status = '') => {
    setLoadingCorrections(true)
    setCorrectionError('')
    try {
      const response = isManager
        ? await api.get('/attendance/corrections', {
            params: status ? { status } : {},
          })
        : await api.get('/attendance/corrections/me', {
            params: status ? { status } : {},
          })
      if (!Array.isArray(response?.data?.data)) {
        throw new Error('The server returned invalid correction requests.')
      }
      setCorrectionRequests(response.data.data)
    } catch (error) {
      setCorrectionError(
        error?.response?.data?.message ||
        error.message ||
        'Unable to load correction requests.',
      )
    } finally {
      setLoadingCorrections(false)
    }
  }, [isManager])

  const loadCorrectionAudit = useCallback(async () => {
    if (!isManager) return
    try {
      const response = await api.get('/attendance/corrections/audit')
      if (Array.isArray(response?.data?.data)) {
        setCorrectionAudit(response.data.data)
      }
    } catch (error) {
      setCorrectionError(
        error?.response?.data?.message ||
        error.message ||
        'Unable to load correction audit history.',
      )
    }
  }, [isManager])

  useEffect(() => {
    if (!user || !role) return
    let active = true
    Promise.resolve().then(async () => {
      if (!active) return
      await loadCorrections(correctionStatus)
      if (isManager) {
        await loadCorrectionAudit()
      }
      if (role === 'EMPLOYEE') {
        try {
          const attendanceResponse = await api.get('/attendance')
          if (Array.isArray(attendanceResponse?.data?.data)) {
            setAttendanceOptions(attendanceResponse.data.data)
          }
        } catch (error) {
          setCorrectionError(
            error?.response?.data?.message ||
            error.message ||
            'Unable to load your attendance records.',
          )
        }
      } else if (role === 'MANAGER') {
        setAttendanceOptions([])
      }
    })
    return () => {
      active = false
    }
  }, [correctionStatus, isManager, loadCorrectionAudit, loadCorrections, role, user])

  const previewRequests = useMemo(
    () => requests.filter(
      (request) => request.request_type !== 'ATTENDANCE_CORRECTION',
    ),
    [requests],
  )
  const visibleRequests = useMemo(
    () => [...previewRequests, ...correctionRequests],
    [previewRequests, correctionRequests],
  )

  const handleSubmit = async (requestData, attendanceId) => {
    if (requestData.request_type !== 'ATTENDANCE_CORRECTION') {
      return submitRequest(requestData, attendanceRecords[0]?.employee_id, attendanceId)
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
      return { ok: false, message: 'At least one proposed timestamp is required.' }
    }
    try {
      await api.post('/attendance/corrections', body)
      await loadCorrections(correctionStatus)
      return { ok: true }
    } catch (error) {
      return {
        ok: false,
        message:
          error?.response?.data?.message ||
          error.message ||
          'Unable to submit the correction request.',
      }
    }
  }

  const handleReview = async (requestId, status, rejectionReason = '') => {
    const correction = correctionRequests.find(
      (request) => request.request_id === requestId,
    )
    if (!correction) {
      return reviewRequest(requestId, status, user?.user_id)
    }

    try {
      const endpoint =
        status === 'APPROVED'
          ? `/attendance/corrections/${requestId}/approve`
          : `/attendance/corrections/${requestId}/reject`
      await api.post(endpoint, status === 'REJECTED'
        ? { reason: rejectionReason }
        : {})
      await loadCorrections(correctionStatus)
      return { ok: true }
    } catch (error) {
      return {
        ok: false,
        message:
          error?.response?.data?.message ||
          error.message ||
          'Unable to review the correction request.',
      }
    }
  }

  if (role !== 'MANAGER' && role !== 'EMPLOYEE') {
    return (
      <p className='py-12 text-center text-text-secondary'>
        Requests are unavailable for this role.
      </p>
    )
  }

  return (
    <div className='animate-fade-in space-y-6'>
      <header className='page-header'>
        <h1 className='page-title'>{isManager ? 'Requests' : 'My Requests'}</h1>
        <p className='page-subtitle'>
          {isManager
            ? 'Review employee requests.'
            : 'Submit and view your requests.'}
        </p>
      </header>

      {(loadingCorrections || correctionError) && (
        <p
          className={`rounded-lg px-4 py-3 text-sm ${
            correctionError
              ? 'border border-rose-200 bg-rose-50 text-rose-700'
              : 'border border-gold/30 bg-gold-light/40 text-text-secondary'
          }`}
        >
          {correctionError || 'Loading correction requests...'}
        </p>
      )}

      {!isManager && (
        <div className='mb-6'>
          <button
            onClick={() => setShowModel(true)}
            className='btn-primary inline-flex items-center gap-2'
          >
            <PlusIcon className='size-4' />
            Submit a request
          </button>
        </div>
      )}

      <RequestHistory
        requests={visibleRequests}
        isManager={isManager}
        onReview={handleReview}
        statusFilter={correctionStatus}
        onStatusFilter={(status) => {
          setCorrectionStatus(status)
          loadCorrections(status)
        }}
        correctionTargets={Object.fromEntries(
          correctionRequests.map((request) => [
            request.request_id,
            request.attendance_id,
          ]),
        )}
        correctionAudit={correctionAudit}
      />
      {!isManager && (
        <ApplyRequestModal
          open={showModel}
          onClose={() => setShowModel(false)}
          onSubmit={handleSubmit}
          attendanceRecords={attendanceOptions}
        />
      )}
    </div>
  )
}

export default Request
