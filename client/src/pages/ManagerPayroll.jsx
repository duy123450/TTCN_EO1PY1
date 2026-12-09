import { useEffect, useRef, useState } from 'react'
import api from '../api/axios'
import { getUserFacingApiError } from '../utils/uiText'

const getPreviousMonth = () => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(new Date())
  const current = Object.fromEntries(parts.map((part) => [part.type, part.value]))
  const date = new Date(Date.UTC(Number(current.year), Number(current.month) - 2, 1))
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`
}

const formatMonth = (month) => {
  const [year, value] = month.split('-').map(Number)
  return new Intl.DateTimeFormat('vi-VN', {
    month: 'long',
    year: 'numeric',
  }).format(new Date(year, value - 1, 1, 12))
}

const formatDate = (value) => {
  if (!value) return 'Không thời hạn'
  const [year, month, day] = value.split('-')
  return `${day}/${month}/${year}`
}

const formatCurrency = (amount) =>
  Number.isFinite(Number(amount))
    ? new Intl.NumberFormat('vi-VN', {
        style: 'currency',
        currency: 'VND',
        maximumFractionDigits: 0,
      }).format(Number(amount))
    : 'Không có dữ liệu'

const formatHours = (minutes) =>
  Number.isFinite(Number(minutes))
    ? `${(Number(minutes) / 60).toFixed(2)} giờ`
    : 'Không có dữ liệu'

const detailSourceLabels = {
  CALCULATED: 'Đã tính',
  MANAGER_ADJUSTMENT: 'Quản lý nhập',
  LEGACY_UNKNOWN: 'Nguồn chưa xác định',
}

const payrollHistoryActionLabels = {
  PAYROLL_ADJUSTMENTS_UPDATED: 'Điều chỉnh bảng lương',
  PAYROLL_FINALIZED: 'Chốt bảng lương',
}

const historyAmountLabels = {
  gross_salary: 'Tổng thu nhập',
  total_deductions: 'Tổng khấu trừ',
  net_salary: 'Thực nhận',
}

const payrollStatusLabels = {
  DRAFT: 'Bản nháp',
  FINALIZED: 'Đã chốt',
  PAID: 'Đã thanh toán',
}

const HistorySnapshot = ({ title, value }) => (
  <div className='rounded-md bg-background p-3'>
    <h5 className='mb-2 font-medium text-text-primary'>{title}</h5>
    {!value ? (
      <p className='text-xs text-text-secondary'>Không có dữ liệu.</p>
    ) : (
      <div className='space-y-2 text-xs text-text-secondary'>
        {Object.entries(historyAmountLabels).map(([field, label]) =>
          value[field] == null ? null : (
            <p key={field}>
              {label}: {formatCurrency(value[field])}
            </p>
          ),
        )}
        {value.payment_status && (
          <p>
            Trạng thái: {payrollStatusLabels[value.payment_status] ?? value.payment_status}
          </p>
        )}
        {Array.isArray(value.adjustments) && (
          <div>
            <p className='font-medium text-text-primary'>Các khoản điều chỉnh</p>
            {value.adjustments.length === 0 ? (
              <p>Không có khoản điều chỉnh.</p>
            ) : (
              <ul className='mt-1 list-disc space-y-1 pl-4'>
                {value.adjustments.map((item, index) => (
                  <li key={`${item.detail_id ?? item.item_name}-${index}`}>
                    {item.item_name} · {item.item_type === 'INCOME' ? 'Thu nhập' : 'Khấu trừ'}
                    {' · '}{formatCurrency(item.amount)}
                    {item.description ? ` · ${item.description}` : ''}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    )}
  </div>
)

const initialAdjustments = (payrolls) =>
  Object.fromEntries(
    payrolls.map((payroll) => [
      payroll.payroll_id,
      payroll.details
        .filter((detail) => detail.source_type === 'MANAGER_ADJUSTMENT')
        .map((detail) => ({
          item_name: detail.item_name,
          item_type: detail.item_type,
          amount: String(detail.amount),
          description: detail.description ?? '',
        })),
    ]),
  )

const ManagerPayroll = () => {
  const [maxMonth] = useState(getPreviousMonth)
  const [month, setMonth] = useState(maxMonth)
  const [payrollState, setPayrollState] = useState({
    month: null,
    data: null,
    error: '',
  })
  const [adjustments, setAdjustments] = useState({})
  const [payrollHistoryState, setPayrollHistoryState] = useState({
    byPayrollId: {},
    loadingByPayrollId: {},
    errorsByPayrollId: {},
  })
  const payrollHistoryRequestVersions = useRef({})
  const [openHistoryPayrollId, setOpenHistoryPayrollId] = useState(null)
  const [working, setWorking] = useState(false)
  const [actionError, setActionError] = useState('')
  const [success, setSuccess] = useState('')
  const [acknowledgeWarnings, setAcknowledgeWarnings] = useState(false)
  const loading = payrollState.month !== month
  const payrollData = loading ? null : payrollState.data
  const loadError = loading ? '' : payrollState.error

  const loadPayrollHistory = async (payrollId) => {
    const key = String(payrollId)
    const requestVersion = (payrollHistoryRequestVersions.current[key] ?? 0) + 1
    payrollHistoryRequestVersions.current[key] = requestVersion
    setPayrollHistoryState((current) => {
      if (payrollHistoryRequestVersions.current[key] !== requestVersion) {
        return current
      }
      return {
        ...current,
        loadingByPayrollId: { ...current.loadingByPayrollId, [key]: true },
        errorsByPayrollId: { ...current.errorsByPayrollId, [key]: '' },
      }
    })
    try {
      const response = await api.get(`/payrolls/${payrollId}/history`)
      const history = response?.data?.data?.history
      if (!Array.isArray(history)) {
        throw new Error('Dữ liệu lịch sử bảng lương không hợp lệ.')
      }
      setPayrollHistoryState((current) => {
        if (payrollHistoryRequestVersions.current[key] !== requestVersion) {
          return current
        }
        return {
          ...current,
          byPayrollId: { ...current.byPayrollId, [key]: history },
          loadingByPayrollId: { ...current.loadingByPayrollId, [key]: false },
        }
      })
    } catch (error) {
      setPayrollHistoryState((current) => {
        if (payrollHistoryRequestVersions.current[key] !== requestVersion) {
          return current
        }
        return {
          ...current,
          loadingByPayrollId: { ...current.loadingByPayrollId, [key]: false },
          errorsByPayrollId: {
            ...current.errorsByPayrollId,
            [key]: getUserFacingApiError(
              error,
              'Không thể tải lịch sử bảng lương. Vui lòng thử lại.',
            ),
          },
        }
      })
    }
  }

  const togglePayrollHistory = (payrollId) => {
    if (openHistoryPayrollId === payrollId) {
      setOpenHistoryPayrollId(null)
      return
    }
    setOpenHistoryPayrollId(payrollId)
    void loadPayrollHistory(payrollId)
  }

  useEffect(() => {
    let active = true
    api.get('/payrolls', { params: { month } })
      .then((response) => {
        const data = response?.data?.data
        if (
          data !== null &&
          (!data || !Array.isArray(data.payrolls))
        ) {
          throw new Error('Dữ liệu bảng lương nhận được không hợp lệ.')
        }
        if (active) {
          setPayrollState({ month, data, error: '' })
          setAdjustments(data ? initialAdjustments(data.payrolls) : {})
        }
      })
      .catch((error) => {
        if (active) {
          setPayrollState({
            month,
            data: null,
            error: getUserFacingApiError(error, 'Không thể tải bảng lương. Vui lòng thử lại.'),
          })
          setAdjustments({})
        }
      })
    return () => {
      active = false
    }
  }, [month])

  const updatePayroll = (payroll) => {
    setPayrollState((current) => {
      if (current.month !== month || !current.data) return current
      const payrolls = current.data.payrolls.map((item) =>
        item.payroll_id === payroll.payroll_id ? payroll : item,
      )
      const statuses = new Set(payrolls.map((item) => item.payment_status))
      return {
        ...current,
        data: {
          ...current.data,
          payment_status: statuses.size === 1 ? payrolls[0].payment_status : 'MIXED',
          payrolls,
        },
      }
    })
    setAdjustments((current) => ({
      ...current,
      [payroll.payroll_id]: initialAdjustments([payroll])[payroll.payroll_id],
    }))
  }

  const handleGenerateDraft = async () => {
    setWorking(true)
    setActionError('')
    setSuccess('')
    try {
      const response = await api.post('/payrolls/drafts', { month })
      const data = response?.data?.data
      if (!data || !Array.isArray(data.payrolls)) {
        throw new Error('Phản hồi tạo bảng lương không hợp lệ.')
      }
      setPayrollState({ month, data, error: '' })
      setAdjustments(initialAdjustments(data.payrolls))
      setSuccess('Đã tạo bảng lương nháp. Vui lòng rà soát các cảnh báo trước khi chốt.')
    } catch (error) {
      setActionError(
        getUserFacingApiError(error, 'Không thể tạo bảng lương nháp. Vui lòng thử lại.'),
      )
    } finally {
      setWorking(false)
    }
  }

  const handleSaveAdjustments = async (payrollId) => {
    const items = adjustments[payrollId] ?? []
    const payload = items.map((item) => ({
      ...item,
      amount: Number(item.amount),
    }))
    if (
      payload.some(
        (item) =>
          !item.item_name.trim() ||
          !item.description.trim() ||
          !Number.isFinite(item.amount) ||
          item.amount < 0,
      )
    ) {
      setActionError('Vui lòng nhập tên, mô tả và số tiền hợp lệ cho từng khoản điều chỉnh.')
      return
    }

    setWorking(true)
    setActionError('')
    setSuccess('')
    try {
      const response = await api.put(`/payrolls/${payrollId}/adjustments`, {
        adjustments: payload,
      })
      const payroll = response?.data?.data
      if (!payroll || payroll.payroll_id !== payrollId) {
        throw new Error('Phản hồi điều chỉnh bảng lương không hợp lệ.')
      }
      updatePayroll(payroll)
      setSuccess(`Đã lưu điều chỉnh cho ${payroll.employee_name}.`)
      if (openHistoryPayrollId === payrollId) {
        await loadPayrollHistory(payrollId)
      }
    } catch (error) {
      setActionError(
        getUserFacingApiError(error, 'Không thể lưu điều chỉnh. Vui lòng thử lại.'),
      )
    } finally {
      setWorking(false)
    }
  }

  const handleFinalize = async () => {
    setWorking(true)
    setActionError('')
    setSuccess('')
    try {
      const response = await api.post(`/payrolls/${month}/finalize`, {
        acknowledge_warnings: acknowledgeWarnings,
      })
      const data = response?.data?.data
      if (!data || !Array.isArray(data.payrolls)) {
        throw new Error('Phản hồi chốt bảng lương không hợp lệ.')
      }
      setPayrollState({ month, data, error: '' })
      setAdjustments(initialAdjustments(data.payrolls))
      setSuccess('Đã chốt bảng lương. Lịch sử kỳ lương này không thể chỉnh sửa.')
      if (openHistoryPayrollId !== null) {
        await loadPayrollHistory(openHistoryPayrollId)
      }
    } catch (error) {
      setActionError(
        getUserFacingApiError(error, 'Không thể chốt bảng lương. Vui lòng rà soát và thử lại.'),
      )
    } finally {
      setWorking(false)
    }
  }

  const updateAdjustment = (payrollId, index, field, value) => {
    setAdjustments((current) => ({
      ...current,
      [payrollId]: (current[payrollId] ?? []).map((item, itemIndex) =>
        itemIndex === index ? { ...item, [field]: value } : item,
      ),
    }))
  }

  const addAdjustment = (payrollId) => {
    setAdjustments((current) => ({
      ...current,
      [payrollId]: [
        ...(current[payrollId] ?? []),
        {
          item_name: '',
          item_type: 'INCOME',
          amount: '',
          description: '',
        },
      ],
    }))
  }

  const removeAdjustment = (payrollId, index) => {
    setAdjustments((current) => ({
      ...current,
      [payrollId]: (current[payrollId] ?? []).filter(
        (_, itemIndex) => itemIndex !== index,
      ),
    }))
  }

  const isFinalized = payrollData?.payment_status === 'FINALIZED'
  const hasWarnings = payrollData?.payrolls.some(
    (payroll) => payroll.review_warnings.length > 0,
  )

  return (
    <div className='animate-fade-in space-y-6'>
      <header className='page-header'>
        <h1 className='page-title'>Tính lương và chốt bảng lương</h1>
        <p className='page-subtitle'>
          Tạo bản nháp từ dữ liệu chấm công đã rà soát, nhập điều chỉnh có căn cứ và chốt kỳ lương.
        </p>
      </header>

      <p className='rounded-lg border border-gold/30 bg-gold-light/40 px-4 py-3 text-sm text-text-secondary'>
        Chỉ tự tính lương giờ theo cấu hình hiệu lực. Thưởng, tăng ca, ngày lễ,
        tháng 13 và khấu trừ chưa có công thức được xác nhận sẽ cần quản lý rà soát.
      </p>

      {success && (
        <p role='status' className='rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800'>
          {success}
        </p>
      )}
      {actionError && (
        <p role='alert' className='rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700'>
          {actionError}
        </p>
      )}
      {loadError && (
        <p role='alert' className='rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700'>
          {loadError}
        </p>
      )}

      <section className='card flex flex-col gap-4 p-4 sm:flex-row sm:items-end sm:justify-between sm:p-5'>
        <label className='flex w-full flex-col gap-2 text-sm font-medium text-text-primary sm:max-w-xs'>
          Tháng tính lương
          <input
            type='month'
            aria-label='Tháng tính lương'
            max={maxMonth}
            value={month}
            onChange={(event) => {
              setMonth(event.target.value)
              setActionError('')
              setSuccess('')
              setAcknowledgeWarnings(false)
            }}
          />
        </label>
        {!payrollData && (
          <button
            type='button'
            className='btn-primary'
            onClick={handleGenerateDraft}
            disabled={loading || working || !month || month > maxMonth}
          >
            {working ? 'Đang tạo bản nháp…' : 'Tạo bảng lương nháp'}
          </button>
        )}
      </section>

      {loading ? (
        <p role='status' className='card p-8 text-center text-sm text-text-secondary'>
          Đang tải bảng lương…
        </p>
      ) : loadError ? (
        <p className='card p-8 text-center text-sm text-text-secondary'>
          Chưa thể hiển thị dữ liệu kỳ lương.
        </p>
      ) : !payrollData ? (
        <p className='card p-8 text-center text-sm text-text-secondary'>
          Chưa có bảng lương cho {formatMonth(month)}. Tạo bản nháp để bắt đầu rà soát.
        </p>
      ) : (
        <>
          <section className='card grid gap-4 p-4 sm:grid-cols-3 sm:p-5'>
            <div>
              <p className='text-sm text-text-secondary'>Kỳ lương</p>
              <p className='mt-1 font-medium text-text-primary'>
                {formatDate(payrollData.period_start)} – {formatDate(payrollData.period_end)}
              </p>
            </div>
            <div>
              <p className='text-sm text-text-secondary'>Ngày thanh toán dự kiến</p>
              <p className='mt-1 font-medium text-text-primary'>
                {formatDate(payrollData.payday)}
              </p>
            </div>
            <div>
              <p className='text-sm text-text-secondary'>Trạng thái</p>
              <p className='mt-1 font-medium text-text-primary'>
                {isFinalized ? 'Đã chốt' : 'Bản nháp'}
              </p>
            </div>
          </section>

          <section className='space-y-4'>
            {payrollData.payrolls.map((payroll) => (
              <article className='card space-y-5 p-4 sm:p-6' key={payroll.payroll_id}>
                <header className='flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4'>
                  <div>
                    <h2 className='font-semibold text-text-primary'>
                      {payroll.employee_name}
                    </h2>
                    <p className='mt-1 text-sm text-text-secondary'>
                      {payroll.employee_type === 'PART_TIME' ? 'Bán thời gian' : 'Toàn thời gian'}
                      {' · '}Mã nhân viên {payroll.employee_id}
                    </p>
                  </div>
                  <span className={`rounded-full px-3 py-1 text-xs font-medium ${
                    payroll.payment_status === 'FINALIZED'
                      ? 'bg-emerald-50 text-emerald-800'
                      : 'bg-amber-50 text-amber-800'
                  }`}>
                    {payroll.payment_status === 'FINALIZED' ? 'Đã chốt' : 'Bản nháp'}
                  </span>
                </header>

                <section className='border-b border-border pb-4'>
                  <button
                    type='button'
                    className='btn-secondary px-3 py-1.5 text-sm'
                    aria-expanded={openHistoryPayrollId === payroll.payroll_id}
                    onClick={() => togglePayrollHistory(payroll.payroll_id)}
                  >
                    {openHistoryPayrollId === payroll.payroll_id
                      ? 'Ẩn lịch sử bảng lương'
                      : 'Xem lịch sử bảng lương'}
                  </button>
                  {openHistoryPayrollId === payroll.payroll_id && (() => {
                    const key = String(payroll.payroll_id)
                    const historyLoading =
                      payrollHistoryState.loadingByPayrollId[key]
                    const historyError =
                      payrollHistoryState.errorsByPayrollId[key]
                    const history = payrollHistoryState.byPayrollId[key]

                    if (historyLoading) {
                      return (
                        <p role='status' className='mt-3 text-sm text-text-secondary'>
                          Đang tải lịch sử bảng lương…
                        </p>
                      )
                    }
                    if (historyError) {
                      return (
                        <div className='mt-3 space-y-2'>
                          <p role='alert' className='text-sm text-rose-700'>
                            {historyError}
                          </p>
                          <button
                            type='button'
                            className='btn-secondary px-3 py-1.5 text-sm'
                            onClick={() => void loadPayrollHistory(payroll.payroll_id)}
                          >
                            Thử tải lại
                          </button>
                        </div>
                      )
                    }
                    if (!history || history.length === 0) {
                      return (
                        <p className='mt-3 text-sm text-text-secondary'>
                          Chưa có lịch sử điều chỉnh hoặc chốt bảng lương.
                        </p>
                      )
                    }
                    return (
                      <ol className='mt-3 space-y-3'>
                        {history.map((event) => (
                          <li
                            key={event.log_id}
                            className='space-y-3 rounded-lg border border-border p-3'
                          >
                            <div>
                              <p className='font-medium text-text-primary'>
                                {payrollHistoryActionLabels[event.action] ?? event.action}
                              </p>
                              <p className='text-xs text-text-secondary'>
                                {event.actor?.username ?? 'Tài khoản không xác định'}
                                {' · '}{event.created_at ?? '—'}
                              </p>
                            </div>
                            <div className='grid gap-3 sm:grid-cols-2'>
                              <HistorySnapshot
                                title='Trước thay đổi'
                                value={event.old_value}
                              />
                              <HistorySnapshot
                                title='Sau thay đổi'
                                value={event.new_value}
                              />
                            </div>
                          </li>
                        ))}
                      </ol>
                    )
                  })()}
                </section>

                <dl className='grid gap-3 sm:grid-cols-2 lg:grid-cols-4'>
                  <Summary label='Giờ làm thường' value={formatHours(payroll.total_working_minutes)} />
                  <Summary label='Tăng ca đã xác nhận' value={formatHours(payroll.total_overtime_minutes)} />
                  <Summary label='Tổng thu nhập' value={formatCurrency(payroll.gross_salary)} />
                  <Summary label='Khấu trừ / thực nhận' value={`${formatCurrency(payroll.total_deductions)} / ${formatCurrency(payroll.net_salary)}`} />
                </dl>

                <div>
                  <h3 className='mb-2 text-sm font-semibold text-text-primary'>Các khoản lương</h3>
                  {payroll.details.length === 0 ? (
                    <p className='text-sm text-text-secondary'>Chưa có khoản lương được tính hoặc nhập.</p>
                  ) : (
                    <ul className='divide-y divide-border'>
                      {payroll.details.map((detail, index) => (
                        <li className='flex flex-wrap justify-between gap-2 py-2 text-sm' key={`${detail.detail_id ?? detail.item_name}-${index}`}>
                          <span className='text-text-primary'>
                            {detail.item_name}
                            <span className='ml-2 text-xs text-text-secondary'>
                              {detailSourceLabels[detail.source_type] ?? 'Nguồn chưa xác định'}
                              {' · '}{detail.item_type === 'INCOME' ? 'Thu nhập' : 'Khấu trừ'}
                            </span>
                            {detail.description && (
                              <span className='mt-1 block text-xs text-text-secondary'>{detail.description}</span>
                            )}
                          </span>
                          <span className='whitespace-nowrap font-medium text-text-primary'>
                            {formatCurrency(detail.amount)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {payroll.calculation_snapshot?.rate_items?.length > 0 && (
                    <div className='mt-3 rounded-lg bg-background p-3 text-xs text-text-secondary'>
                      {payroll.calculation_snapshot.rate_items.map((rate) => (
                        <p key={`${rate.config_id}-${rate.rate_type}-${rate.effective_from}`}>
                          {rate.rate_type === 'PROBATION' ? 'Thử việc' : 'Thông thường'}:
                          {' '}{formatCurrency(rate.hourly_rate)}/giờ, {rate.minutes} phút
                          {' '}({formatDate(rate.effective_from)} – {formatDate(rate.effective_to)})
                        </p>
                      ))}
                    </div>
                  )}
                </div>

                {payroll.review_warnings.length > 0 && (
                  <div className='rounded-lg border border-amber-200 bg-amber-50 p-4'>
                    <h3 className='font-medium text-amber-900'>Cần rà soát ({payroll.review_warnings.length})</h3>
                    <ul className='mt-2 list-disc space-y-1 pl-5 text-sm text-amber-900'>
                      {payroll.review_warnings.map((warning, index) => (
                        <li key={`${warning.code}-${warning.attendance_id ?? warning.request_id ?? index}`}>
                          {warning.message}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {!isFinalized && (
                  <section className='space-y-3 border-t border-border pt-4'>
                    <div className='flex flex-wrap items-center justify-between gap-2'>
                      <h3 className='font-semibold text-text-primary'>Điều chỉnh do quản lý xác nhận</h3>
                      <button
                        type='button'
                        className='btn-secondary px-3 py-1.5 text-sm'
                        onClick={() => addAdjustment(payroll.payroll_id)}
                      >
                        Thêm khoản
                      </button>
                    </div>
                    <p className='text-xs text-text-secondary'>
                      Ghi rõ căn cứ. Các khoản nhập tay được lưu riêng, không thay đổi khoản đã tính.
                    </p>
                    {(adjustments[payroll.payroll_id] ?? []).map((item, index) => (
                      <div className='grid gap-3 rounded-lg border border-border p-3 sm:grid-cols-2 lg:grid-cols-5' key={`${payroll.payroll_id}-${index}`}>
                        <label className='flex flex-col gap-1 text-xs font-medium text-text-secondary'>
                          Tên khoản
                          <input value={item.item_name} onChange={(event) => updateAdjustment(payroll.payroll_id, index, 'item_name', event.target.value)} />
                        </label>
                        <label className='flex flex-col gap-1 text-xs font-medium text-text-secondary'>
                          Loại
                          <select value={item.item_type} onChange={(event) => updateAdjustment(payroll.payroll_id, index, 'item_type', event.target.value)}>
                            <option value='INCOME'>Thu nhập</option>
                            <option value='DEDUCTION'>Khấu trừ</option>
                          </select>
                        </label>
                        <label className='flex flex-col gap-1 text-xs font-medium text-text-secondary'>
                          Số tiền (₫)
                          <input type='number' min='0' step='0.01' value={item.amount} onChange={(event) => updateAdjustment(payroll.payroll_id, index, 'amount', event.target.value)} />
                        </label>
                        <label className='flex flex-col gap-1 text-xs font-medium text-text-secondary lg:col-span-2'>
                          Mô tả / căn cứ
                          <input value={item.description} onChange={(event) => updateAdjustment(payroll.payroll_id, index, 'description', event.target.value)} />
                        </label>
                        <button
                          type='button'
                          className='btn-secondary px-3 py-1.5 text-sm sm:col-span-2 lg:col-span-5 lg:justify-self-start'
                          onClick={() => removeAdjustment(payroll.payroll_id, index)}
                        >
                          Xóa khoản
                        </button>
                      </div>
                    ))}
                    <button
                      type='button'
                      className='btn-secondary'
                      disabled={working}
                      onClick={() => handleSaveAdjustments(payroll.payroll_id)}
                    >
                      {working ? 'Đang lưu…' : 'Lưu điều chỉnh'}
                    </button>
                  </section>
                )}
              </article>
            ))}
          </section>

          {!isFinalized && (
            <section className='card space-y-4 p-4 sm:p-5'>
              <label className='flex items-start gap-3 text-sm text-text-primary'>
                <input
                  type='checkbox'
                  checked={acknowledgeWarnings}
                  onChange={(event) => setAcknowledgeWarnings(event.target.checked)}
                  disabled={working}
                />
                <span>
                  Tôi đã rà soát dữ liệu, các khoản điều chỉnh và các cảnh báo; hiểu rằng
                  các chính sách chưa xác nhận không được tự động tính.
                </span>
              </label>
              <button
                type='button'
                className='btn-primary'
                disabled={working || !acknowledgeWarnings}
                onClick={handleFinalize}
              >
                {working ? 'Đang chốt…' : 'Xác nhận và chốt bảng lương'}
              </button>
              {hasWarnings && (
                <p className='text-sm text-amber-800'>
                  Kỳ lương có cảnh báo. Chỉ tiếp tục sau khi đã rà soát và xác nhận.
                </p>
              )}
            </section>
          )}
        </>
      )}
    </div>
  )
}

const Summary = ({ label, value }) => (
  <div className='rounded-lg bg-background p-3'>
    <p className='text-xs text-text-secondary'>{label}</p>
    <p className='mt-1 text-sm font-semibold text-text-primary'>{value}</p>
  </div>
)

export default ManagerPayroll
