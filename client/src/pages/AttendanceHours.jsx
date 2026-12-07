import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import api from '../api/axios'
import {
  payrollPreviewConfig,
} from '../assets/payroll-preview-data'
import { getPayrollPeriod } from '../utils/payroll-calculations'
import { getUserFacingApiError } from '../utils/uiText'

const getCurrentVietnamMonth = () => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(new Date())
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]))
  return `${values.year}-${values.month}`
}

const formatDate = (value) => {
  if (typeof value !== 'string') return '—'
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!match) return '—'
  const [, year, month, day] = match
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day), 5))
  return new Intl.DateTimeFormat('vi-VN', {
    dateStyle: 'medium',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(date)
}

const formatMinutes = (minutes) => {
  if (!Number.isSafeInteger(minutes) || minutes < 0) return '—'
  return `${Math.floor(minutes / 60)} giờ ${minutes % 60} phút`
}

const AttendanceHours = () => {
  const [payrollMonth, setPayrollMonth] = useState(getCurrentVietnamMonth)
  const [requestState, setRequestState] = useState({
    key: null,
    summary: null,
    error: '',
  })
  const period = useMemo(
    () => getPayrollPeriod(payrollMonth, payrollPreviewConfig),
    [payrollMonth],
  )
  const requestKey = `${period.startDate}:${period.endDate}`

  useEffect(() => {
    let active = true
    api.get('/attendance/hours-summary', {
      params: {
        start_date: period.startDate,
        end_date: period.endDate,
      },
    })
      .then((response) => {
        const data = response?.data?.data
        if (!Array.isArray(data?.employees)) {
          throw new Error('Dữ liệu tổng hợp giờ công không hợp lệ.')
        }
        if (active) setRequestState({ key: requestKey, summary: data, error: '' })
      })
      .catch((requestError) => {
        if (!active) return
        setRequestState({
          key: requestKey,
          summary: null,
          error: getUserFacingApiError(
            requestError,
            'Không thể tải dữ liệu tổng hợp giờ công. Vui lòng thử lại.',
          ),
        })
      })

    return () => {
      active = false
    }
  }, [period.endDate, period.startDate, requestKey])

  const loading = requestState.key !== requestKey
  const summary = loading ? null : requestState.summary
  const error = loading ? '' : requestState.error
  const employees = summary?.employees ?? []
  const warningCount = employees.reduce(
    (total, employee) => total + employee.warnings.length,
    0,
  )
  const totals = employees.reduce(
    (result, employee) => ({
      regular: result.regular + employee.regular_working_minutes,
      overtime: result.overtime + employee.confirmed_overtime_minutes,
    }),
    { regular: 0, overtime: 0 },
  )

  return (
    <div className='animate-fade-in space-y-6'>
      <header className='page-header'>
        <h1 className='page-title'>Tổng hợp giờ công</h1>
        <p className='page-subtitle'>
          Xem thời gian làm việc và làm thêm đã xác nhận theo kỳ lương.
        </p>
      </header>

      <section className='card flex flex-col gap-4 p-4 sm:flex-row sm:items-end sm:justify-between sm:p-5'>
        <label className='flex w-full flex-col gap-2 text-sm font-medium text-text-primary sm:max-w-xs'>
          Tháng tổng hợp
          <input
            aria-label='Tháng tổng hợp'
            type='month'
            value={payrollMonth}
            onChange={(event) => {
              if (/^\d{4}-(0[1-9]|1[0-2])$/.test(event.target.value)) {
                setPayrollMonth(event.target.value)
              }
            }}
          />
        </label>
        <dl className='text-sm'>
          <dt className='text-text-secondary'>Kỳ lương</dt>
          <dd className='mt-1 font-medium text-text-primary'>
            {formatDate(period.startDate)} – {formatDate(period.endDate)}
          </dd>
        </dl>
      </section>

      {error && (
        <p
          role='alert'
          className='rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700'
        >
          {error}
        </p>
      )}

      {warningCount > 0 && !loading && (
        <section
          aria-labelledby='attendance-hours-warnings'
          className='rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-950'
        >
          <h2 id='attendance-hours-warnings' className='font-semibold'>
            Cần rà soát {warningCount} cảnh báo dữ liệu
          </h2>
          <ul className='mt-2 list-inside list-disc space-y-1 text-sm'>
            {employees.flatMap((employee) =>
              employee.warnings.map((warning, index) => (
                <li key={`${employee.employee_id}-${warning.code}-${index}`}>
                  <span className='font-medium'>{employee.full_name}:</span>{' '}
                  {warning.message}
                  {warning.attendance_id != null && (
                    <>
                      {' '}
                      <Link
                        className='underline'
                        to='/attendance'
                        aria-label={`Xem chấm công của ${employee.full_name}`}
                      >
                        Xem chấm công
                      </Link>
                    </>
                  )}
                  {warning.request_id != null && (
                    <>
                      {' '}
                      <Link className='underline' to='/request'>
                        Xem yêu cầu
                      </Link>
                    </>
                  )}
                </li>
              )),
            )}
          </ul>
        </section>
      )}

      <section className='card overflow-hidden'>
        <div className='border-b border-border px-4 py-4 sm:px-6'>
          <h2 className='font-semibold text-text-primary'>
            Giờ công theo nhân viên
          </h2>
          <p className='mt-1 text-sm text-text-secondary'>
            Giờ làm việc thường và giờ làm thêm đã xác nhận được hiển thị riêng.
          </p>
        </div>
        {loading ? (
          <p role='status' className='px-5 py-10 text-center text-sm text-text-secondary'>
            Đang tải dữ liệu tổng hợp…
          </p>
        ) : error ? (
          <p className='px-5 py-10 text-center text-sm text-text-secondary'>
            Chưa thể hiển thị dữ liệu cho kỳ này.
          </p>
        ) : employees.length === 0 ? (
          <p className='px-5 py-10 text-center text-sm text-text-secondary'>
            Không có hồ sơ nhân viên trong hệ thống.
          </p>
        ) : (
          <div className='overflow-x-auto'>
            <table className='table-modern min-w-[760px]'>
              <thead>
                <tr>
                  <th>Nhân viên</th>
                  <th>Giờ làm việc</th>
                  <th>Làm thêm đã xác nhận</th>
                  <th>Bản ghi chấm công</th>
                  <th>Cảnh báo</th>
                </tr>
              </thead>
              <tbody>
                {employees.map((employee) => (
                  <tr key={employee.employee_id}>
                    <td className='font-medium text-text-primary'>
                      {employee.full_name}
                    </td>
                    <td className='whitespace-nowrap text-text-secondary'>
                      {formatMinutes(employee.regular_working_minutes)}
                    </td>
                    <td className='whitespace-nowrap text-text-secondary'>
                      {formatMinutes(employee.confirmed_overtime_minutes)}
                    </td>
                    <td className='text-text-secondary'>
                      {employee.attendance_record_count}
                    </td>
                    <td className='text-text-secondary'>
                      {employee.warnings.length === 0
                        ? 'Không có'
                        : employee.warnings.length}
                    </td>
                  </tr>
                ))}
                <tr className='font-semibold'>
                  <td>Tổng cộng</td>
                  <td>{formatMinutes(totals.regular)}</td>
                  <td>{formatMinutes(totals.overtime)}</td>
                  <td colSpan={2}>—</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </section>

      {!loading && !error && (
        <p className='text-sm text-text-secondary'>
          Để xem chi tiết bản ghi, mở{' '}
          <Link className='font-medium text-brand underline' to='/attendance'>
            Chấm công
          </Link>{' '}
          hoặc{' '}
          <Link className='font-medium text-brand underline' to='/request'>
            Yêu cầu
          </Link>
          .
        </p>
      )}
    </div>
  )
}

export default AttendanceHours
