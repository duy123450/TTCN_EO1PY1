import { useEffect, useState } from 'react'
import api from '../api/axios'
import {
  formatReportingMinutes,
  getCalendarMonthDates,
  getCurrentVietnamMonth,
  isAttendanceHoursAggregate,
} from '../utils/reporting-period'
import { getUserFacingApiError } from '../utils/uiText'

const Card = ({ label, value, detail }) => (
  <section className="rounded-lg border border-gray-200 bg-white p-5 shadow-sm">
    <h2 className="text-sm font-medium text-gray-500">{label}</h2>
    <p className="mt-2 text-2xl font-semibold text-gray-900">{value}</p>
    {detail && <p className="mt-1 text-sm text-gray-500">{detail}</p>}
  </section>
)

const ManagerDashboard = () => {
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
      api.get('/manager/dashboard', { params: { month } }),
      api.get('/attendance/hours-summary', {
        params: { ...dates, aggregate: 'true' },
      }),
    ])
      .then(([dashboardResponse, attendanceResponse]) => {
        const dashboard = dashboardResponse.data.data
        const attendance = attendanceResponse.data.data
        if (
          !dashboard?.personnel ||
          !Number.isSafeInteger(dashboard.published_shift_count) ||
          dashboard.published_shift_count < 0 ||
          !Object.values(dashboard.personnel).every(
            (value) => Number.isSafeInteger(value) && value >= 0,
          ) ||
          !isAttendanceHoursAggregate(attendance)
        ) {
          throw new Error('Dữ liệu tổng quan không đúng định dạng.')
        }
        if (active) {
          setRequestState({
            key: month,
            result: { dashboard, attendance },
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
              'Không thể tải dữ liệu tổng quan. Vui lòng thử lại.',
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
  const attendanceDataExists =
    attendanceRecordCount > 0 ||
    confirmedOvertimeRecordCount > 0 ||
    hasUnconfirmedOvertime
  const dashboard = result?.dashboard
  const personnel = dashboard?.personnel

  return (
    <main className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Tổng quan quản lý</h1>
          <p className="mt-1 text-sm text-gray-600">
            Thống kê nhân sự, lịch làm việc và chấm công theo tháng.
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
        <p role="status" className="text-sm text-gray-600">Đang tải dữ liệu...</p>
      ) : (
        result && (
          <>
            <section aria-label="Trạng thái nhân sự hiện tại" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <h2 className="text-sm font-medium text-gray-700 sm:col-span-2 lg:col-span-4">
                Trạng thái nhân sự hiện tại
              </h2>
              <Card label="Tổng nhân sự" value={personnel.total_employees} />
              <Card label="Đang làm việc" value={personnel.active_employees} />
              <Card label="Đang nghỉ phép" value={personnel.on_leave_employees} />
              <Card label="Đã nghỉ việc" value={personnel.resigned_employees} />
            </section>
            <section aria-label="Thống kê hoạt động" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Card
                label="Ca làm đã công bố"
                value={dashboard.published_shift_count}
                detail={`${dashboard.start_date} – ${dashboard.end_date}`}
              />
              <Card
                label="Thời gian làm việc ghi nhận"
                value={
                  attendanceRecordCount > 0
                    ? formatReportingMinutes(regularMinutes)
                    : '—'
                }
                detail={
                  attendanceRecordCount === 0
                    ? 'Chưa có bản ghi chấm công trong kỳ.'
                    : `${attendanceRecordCount} bản ghi chấm công`
                }
              />
              <Card
                label="Tăng ca đã xác nhận"
                value={
                  confirmedOvertimeRecordCount > 0 || hasUnconfirmedOvertime
                    ? formatReportingMinutes(confirmedOvertimeMinutes)
                    : '—'
                }
                detail={`${confirmedOvertimeRecordCount} bản ghi tăng ca đã xác nhận`}
              />
            </section>
            {warnings.length > 0 && (
              <p className="rounded-md bg-amber-50 p-4 text-sm text-amber-800">
                Có {warnings.length} cảnh báo từ dữ liệu chấm công hoặc tăng ca.
                Các dữ liệu chưa hợp lệ/chưa xác nhận không được tính vào tổng hợp.
              </p>
            )}
            {!attendanceDataExists && dashboard.published_shift_count === 0 && (
              <p className="rounded-md bg-gray-50 p-4 text-sm text-gray-600">
                Chưa có dữ liệu lịch làm việc hoặc chấm công trong kỳ đã chọn.
              </p>
            )}
          </>
        )
      )}
    </main>
  )
}

export default ManagerDashboard
