import { useEffect, useState } from 'react'
import api from '../api/axios'
import {
  formatReportingMinutes,
  getCalendarMonthDates,
  getCurrentVietnamMonth,
  isAttendanceHoursAggregate,
} from '../utils/reporting-period'
import { getUserFacingApiError } from '../utils/uiText'

const formatCurrency = (amount) =>
  Number.isFinite(amount)
    ? new Intl.NumberFormat('vi-VN', {
        style: 'currency',
        currency: 'VND',
        maximumFractionDigits: 0,
      }).format(amount)
    : '—'

const Summary = ({ label, value, detail }) => (
  <section className="rounded-lg border border-gray-200 bg-white p-5 shadow-sm">
    <h2 className="text-sm font-medium text-gray-500">{label}</h2>
    <p className="mt-2 text-xl font-semibold text-gray-900">{value}</p>
    {detail && <p className="mt-1 text-sm text-gray-500">{detail}</p>}
  </section>
)

const ManagerReports = () => {
  const [month, setMonth] = useState(getCurrentVietnamMonth)
  const [requestState, setRequestState] = useState({
    key: null,
    result: null,
    error: '',
  })

  useEffect(() => {
    let active = true
    const dates = getCalendarMonthDates(month)
    if (!dates) return undefined
    Promise.all([
      api.get('/manager/reports', { params: { month } }),
      api.get('/attendance/hours-summary', {
        params: { ...dates, aggregate: 'true' },
      }),
    ])
      .then(([reportResponse, attendanceResponse]) => {
        const report = reportResponse?.data?.data
        const attendance = attendanceResponse?.data?.data
        if (
          !report ||
          !isAttendanceHoursAggregate(attendance) ||
          !Number.isSafeInteger(report.finalized_payroll_count) ||
          report.finalized_payroll_count < 0 ||
          ![
            report.total_gross_salary,
            report.total_deductions,
            report.total_net_salary,
          ].every((amount) => Number.isFinite(amount) && amount >= 0)
        ) {
          throw new Error('Dữ liệu báo cáo không đúng định dạng.')
        }
        if (active) {
          setRequestState({
            key: month,
            result: { report, attendance },
            error: '',
          })
        }
      })
      .catch((requestError) => {
        if (active) {
          setRequestState({
            key: month,
            result: null,
            error: getUserFacingApiError(
              requestError,
              'Không thể tải báo cáo. Vui lòng thử lại.',
            ),
          })
        }
      })

    return () => {
      active = false
    }
  }, [month])

  const loading = requestState.key !== month
  const result = loading ? null : requestState.result
  const error = loading ? '' : requestState.error
  const attendance = result?.attendance
  const attendanceRecordCount = attendance?.attendance_record_count ?? 0
  const confirmedOvertimeRecordCount =
    attendance?.confirmed_overtime_record_count ?? 0
  const regularMinutes = attendance?.regular_working_minutes ?? 0
  const confirmedOvertimeMinutes =
    attendance?.confirmed_overtime_minutes ?? 0
  const warnings = attendance?.warnings ?? []
  const hasUnconfirmedOvertime = warnings.some((warning) =>
    String(warning.code ?? '').startsWith('OVERTIME'),
  )
  const report = result?.report
  const attendanceDataExists =
    attendanceRecordCount > 0 ||
    confirmedOvertimeRecordCount > 0 ||
    hasUnconfirmedOvertime
  const payrollExists = report?.finalized_payroll_count > 0

  return (
    <main className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Báo cáo quản lý</h1>
          <p className="mt-1 text-sm text-gray-600">
            Tổng hợp giờ công, tăng ca đã xác nhận và bảng lương đã chốt.
          </p>
        </div>
        <label className="flex flex-col gap-1 text-sm font-medium text-gray-700">
          Kỳ báo cáo
          <input
            aria-label="Kỳ báo cáo"
            className="rounded-md border border-gray-300 px-3 py-2"
            type="month"
            value={month}
            onChange={(event) => {
              if (/^\d{4}-(0[1-9]|1[0-2])$/.test(event.target.value)) {
                setMonth(event.target.value)
              }
            }}
          />
        </label>
      </header>

      {error && (
        <div role="alert" className="rounded-md bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      )}
      {loading ? (
        <p role="status" className="text-sm text-gray-600">Đang tải báo cáo...</p>
      ) : (
        report && (
          <>
            <section aria-label="Báo cáo giờ công" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Summary
                label="Giờ làm việc hợp lệ"
                value={
                  attendanceRecordCount > 0
                    ? formatReportingMinutes(regularMinutes)
                    : '—'
                }
                detail={
                  attendanceRecordCount > 0
                    ? `${attendanceRecordCount} bản ghi chấm công`
                    : 'Chưa có bản ghi chấm công trong kỳ.'
                }
              />
              <Summary
                label="Tăng ca đã xác nhận"
                value={
                  confirmedOvertimeRecordCount > 0 || hasUnconfirmedOvertime
                    ? formatReportingMinutes(confirmedOvertimeMinutes)
                    : '—'
                }
                detail={`${confirmedOvertimeRecordCount} bản ghi tăng ca đã xác nhận`}
              />
              <Summary
                label="Cảnh báo cần rà soát"
                value={warnings.length}
                detail="Dữ liệu chưa hợp lệ hoặc chưa được xác nhận không được tính."
              />
            </section>

            <section aria-label="Báo cáo bảng lương" className="rounded-lg border border-gray-200 bg-white p-5 shadow-sm">
              <h2 className="text-lg font-semibold text-gray-900">
                Bảng lương đã chốt
              </h2>
              {payrollExists ? (
                <dl className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <dt className="text-sm text-gray-500">Số bảng lương</dt>
                    <dd className="mt-1 font-semibold text-gray-900">
                      {report.finalized_payroll_count}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-sm text-gray-500">Tổng thu nhập</dt>
                    <dd className="mt-1 font-semibold text-gray-900">
                      {formatCurrency(report.total_gross_salary)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-sm text-gray-500">Tổng khấu trừ</dt>
                    <dd className="mt-1 font-semibold text-gray-900">
                      {formatCurrency(report.total_deductions)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-sm text-gray-500">Tổng thực nhận</dt>
                    <dd className="mt-1 font-semibold text-gray-900">
                      {formatCurrency(report.total_net_salary)}
                    </dd>
                  </div>
                </dl>
              ) : (
                <p className="mt-3 text-sm text-gray-600">
                  Không có bảng lương đã chốt trong kỳ đã chọn.
                </p>
              )}
            </section>

            {!attendanceDataExists && !payrollExists && (
              <p className="rounded-md bg-gray-50 p-4 text-sm text-gray-600">
                Không có dữ liệu giờ công hoặc bảng lương đã chốt trong kỳ đã chọn.
              </p>
            )}
          </>
        )
      )}
    </main>
  )
}

export default ManagerReports
