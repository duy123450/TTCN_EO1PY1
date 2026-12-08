import { useEffect, useState } from 'react'
import api from '../api/axios'
import { getUserFacingApiError } from '../utils/uiText'

const formatMonth = (month) => {
  const [year, value] = month.split('-').map(Number)
  return new Intl.DateTimeFormat('vi-VN', {
    month: 'long',
    year: 'numeric',
  }).format(new Date(year, value - 1, 1, 12))
}

const formatDate = (value) => {
  if (typeof value !== 'string') return 'Không có dữ liệu'
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!match) return 'Không có dữ liệu'
  return `${match[3]}/${match[2]}/${match[1]}`
}

const formatFinalizedAt = (value) => {
  if (typeof value !== 'string') return 'Không có dữ liệu'
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/)
  if (!match) return formatDate(value)
  return `${match[3]}/${match[2]}/${match[1]} ${match[4]}:${match[5]}`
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

const EmployeePayslip = () => {
  const [periods, setPeriods] = useState([])
  const [selectedMonth, setSelectedMonth] = useState('')
  const [periodsLoading, setPeriodsLoading] = useState(true)
  const [periodsError, setPeriodsError] = useState('')
  const [payslipState, setPayslipState] = useState({
    month: null,
    data: null,
    error: '',
    notFound: false,
  })

  useEffect(() => {
    let active = true
    api.get('/payrolls/me')
      .then((response) => {
        const availablePeriods = response?.data?.data?.periods
        if (!Array.isArray(availablePeriods)) {
          throw new Error('Dữ liệu kỳ lương nhận được không hợp lệ.')
        }
        if (active) {
          setPeriods(availablePeriods)
          setSelectedMonth(availablePeriods[0]?.month ?? '')
          setPeriodsError('')
        }
      })
      .catch((error) => {
        if (active) {
          setPeriods([])
          setPeriodsError(
            getUserFacingApiError(error, 'Không thể tải danh sách kỳ lương. Vui lòng thử lại.'),
          )
        }
      })
      .finally(() => {
        if (active) setPeriodsLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (!selectedMonth) return undefined
    let active = true
    api.get('/payrolls/me', { params: { month: selectedMonth } })
      .then((response) => {
        const payslip = response?.data?.data?.payslip
        if (!payslip || !Array.isArray(payslip.details)) {
          throw new Error('Dữ liệu phiếu lương nhận được không hợp lệ.')
        }
        if (active) {
          setPayslipState({
            month: selectedMonth,
            data: payslip,
            error: '',
            notFound: false,
          })
        }
      })
      .catch((error) => {
        if (active) {
          const notFound = error?.response?.status === 404
          setPayslipState({
            month: selectedMonth,
            data: null,
            error: notFound
              ? 'Chưa có phiếu lương đã chốt cho kỳ này.'
              : getUserFacingApiError(error, 'Không thể tải phiếu lương. Vui lòng thử lại.'),
            notFound,
          })
        }
      })
    return () => {
      active = false
    }
  }, [selectedMonth])

  const loadingPayslip = Boolean(
    selectedMonth && payslipState.month !== selectedMonth,
  )
  const payslip =
    payslipState.month === selectedMonth ? payslipState.data : null
  const payslipError =
    payslipState.month === selectedMonth ? payslipState.error : ''

  return (
    <div className='space-y-6 p-4 md:p-6'>
      <header>
        <p className='text-xs font-semibold uppercase tracking-[0.16em] text-brand'>
          Tiền lương
        </p>
        <h1 className='mt-1 text-2xl font-bold text-gray-900'>Phiếu lương của tôi</h1>
        <p className='mt-2 text-sm text-gray-600'>
          Chỉ hiển thị phiếu lương đã được quản lý chốt.
        </p>
      </header>

      {periodsLoading ? (
        <div role='status' className='rounded-lg border border-gray-200 bg-white p-6 text-sm text-gray-600'>
          Đang tải các kỳ lương...
        </div>
      ) : periodsError ? (
        <div role='alert' className='rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700'>
          {periodsError}
        </div>
      ) : periods.length === 0 ? (
        <div className='rounded-lg border border-gray-200 bg-white p-6'>
          <h2 className='font-semibold text-gray-900'>Chưa có phiếu lương đã chốt</h2>
          <p className='mt-2 text-sm text-gray-600'>
            Phiếu lương sẽ xuất hiện tại đây sau khi kỳ lương được chốt.
          </p>
        </div>
      ) : (
        <>
          <div className='max-w-sm'>
            <label htmlFor='payslip-month' className='mb-2 block text-sm font-medium text-gray-700'>
              Kỳ lương
            </label>
            <select
              id='payslip-month'
              value={selectedMonth}
              onChange={(event) => setSelectedMonth(event.target.value)}
              className='w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20'
            >
              {periods.map((period) => (
                <option key={period.month} value={period.month}>
                  {formatMonth(period.month)}
                </option>
              ))}
            </select>
          </div>

          {loadingPayslip ? (
            <div role='status' className='rounded-lg border border-gray-200 bg-white p-6 text-sm text-gray-600'>
              Đang tải phiếu lương...
            </div>
          ) : payslipError ? (
            <div
              role={payslipState.notFound ? 'status' : 'alert'}
              className={`rounded-lg border p-4 text-sm ${
                payslipState.notFound
                  ? 'border-gray-200 bg-white text-gray-600'
                  : 'border-red-200 bg-red-50 text-red-700'
              }`}
            >
              {payslipError}
            </div>
          ) : payslip ? (
            <article className='space-y-5 rounded-xl border border-gray-200 bg-white p-5 shadow-sm md:p-7'>
              <div className='flex flex-wrap items-start justify-between gap-3 border-b border-gray-100 pb-4'>
                <div>
                  <h2 className='text-lg font-semibold text-gray-900'>
                    Phiếu lương {formatMonth(selectedMonth)}
                  </h2>
                  <p className='mt-1 text-sm text-gray-600'>
                    {formatDate(payslip.period_start)} – {formatDate(payslip.period_end)}
                  </p>
                </div>
                <span className='rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700'>
                  {payslip.payment_status === 'PAID' ? 'Đã thanh toán' : 'Đã chốt'}
                </span>
              </div>

              <dl className='grid gap-4 sm:grid-cols-2'>
                <div>
                  <dt className='text-xs text-gray-500'>Nhân viên</dt>
                  <dd className='mt-1 font-medium text-gray-900'>{payslip.employee_name}</dd>
                </div>
                <div>
                  <dt className='text-xs text-gray-500'>Loại nhân viên</dt>
                  <dd className='mt-1 font-medium text-gray-900'>
                    {payslip.employee_type === 'FULL_TIME' ? 'Toàn thời gian' : 'Bán thời gian'}
                  </dd>
                </div>
                <div>
                  <dt className='text-xs text-gray-500'>Giờ làm thường</dt>
                  <dd className='mt-1 font-medium text-gray-900'>
                    {formatHours(payslip.total_working_minutes)}
                  </dd>
                </div>
                <div>
                  <dt className='text-xs text-gray-500'>Giờ làm thêm đã ghi nhận</dt>
                  <dd className='mt-1 font-medium text-gray-900'>
                    {formatHours(payslip.total_overtime_minutes)}
                  </dd>
                </div>
              </dl>

              <section aria-labelledby='payslip-details-heading'>
                <h3 id='payslip-details-heading' className='mb-3 font-semibold text-gray-900'>
                  Chi tiết thu nhập và khấu trừ
                </h3>
                {payslip.details.length === 0 ? (
                  <p className='rounded-lg bg-gray-50 p-4 text-sm text-gray-600'>
                    Không có khoản thu nhập hoặc khấu trừ riêng trong kỳ này.
                  </p>
                ) : (
                  <div className='divide-y divide-gray-100 rounded-lg border border-gray-200'>
                    {payslip.details.map((detail, index) => (
                      <div
                        key={`${detail.item_type}-${detail.item_name}-${index}`}
                        className='flex flex-wrap items-start justify-between gap-2 p-3'
                      >
                        <div>
                          <p className='text-sm font-medium text-gray-900'>{detail.item_name}</p>
                          {detail.description && (
                            <p className='mt-1 text-xs text-gray-500'>{detail.description}</p>
                          )}
                          <p className='mt-1 text-xs text-gray-500'>
                            {detail.item_type === 'DEDUCTION' ? 'Khấu trừ' : 'Thu nhập'}
                          </p>
                        </div>
                        <p className='text-sm font-semibold text-gray-900'>
                          {formatCurrency(detail.amount)}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <dl className='space-y-3 border-t border-gray-100 pt-4'>
                <div className='flex justify-between gap-3 text-sm'>
                  <dt className='text-gray-600'>Tổng thu nhập</dt>
                  <dd className='font-medium text-gray-900'>{formatCurrency(payslip.gross_salary)}</dd>
                </div>
                <div className='flex justify-between gap-3 text-sm'>
                  <dt className='text-gray-600'>Tổng khấu trừ</dt>
                  <dd className='font-medium text-gray-900'>{formatCurrency(payslip.total_deductions)}</dd>
                </div>
                <div className='flex justify-between gap-3 border-t border-gray-100 pt-3'>
                  <dt className='font-semibold text-gray-900'>Thực nhận</dt>
                  <dd className='text-lg font-bold text-brand'>{formatCurrency(payslip.net_salary)}</dd>
                </div>
              </dl>

              <p className='text-xs text-gray-500'>
                Chốt lúc: {formatFinalizedAt(payslip.finalized_at)}
              </p>
            </article>
          ) : null}
        </>
      )}
    </div>
  )
}

export default EmployeePayslip
