import { useState } from 'react'
import {
  CalendarCheckIcon,
  CalendarDaysIcon,
  Clock3Icon,
  DollarSignIcon,
  FileTextIcon,
  UsersIcon,
} from 'lucide-react'
import {
  dummyAttendanceData,
  dummyEmployeeData,
  dummyPayrollData,
  dummyRequestData,
  dummyShiftData,
  dummyShiftSwitchData,
} from '../assets/mockup-data'
import {
  getEmployeeTypeLabel,
  getRequestTypeLabel,
  getStatusLabel,
} from '../utils/uiText'

const getDateOnly = (value) =>
  typeof value === 'string' ? value.slice(0, 10) : ''

const getToday = () => {
  const date = new Date()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

const formatDate = (value) => {
  const dateOnly = getDateOnly(value)
  if (!dateOnly) return '—'
  return new Date(`${dateOnly}T12:00:00`).toLocaleDateString('vi-VN', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

const formatTime = (value) => {
  if (typeof value !== 'string') return '—'
  return value.length > 10 ? value.slice(11, 16) : value.slice(0, 5)
}

const formatMinutes = (minutes) => {
  if (typeof minutes !== 'number') return '—'
  return `${Math.floor(minutes / 60)} giờ ${minutes % 60} phút`
}

const formatCurrency = (amount) => {
  if (typeof amount !== 'number') return '—'
  return new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency: 'VND',
    maximumFractionDigits: 0,
  }).format(amount)
}

const getStatusClass = (status) => {
  if (status === 'PENDING') return 'bg-gold-light text-brand-dark'
  if (['PRESENT', 'PAID', 'APPROVED'].includes(status)) {
    return 'bg-brand/10 text-brand'
  }
  return 'bg-background text-text-secondary'
}

const ManagerDashboard = () => {
  const today = getToday()
  const availableDates = [
    ...dummyShiftData.map((shift) => shift.work_date),
    ...dummyAttendanceData.map((record) => getDateOnly(record.check_in)),
    ...dummyRequestData.map((request) => getDateOnly(request.created_at)),
    ...dummyShiftSwitchData.map((request) => getDateOnly(request.created_at)),
    ...dummyPayrollData.flatMap((payroll) => [
      payroll.period_start,
      payroll.period_end,
    ]),
  ]
    .filter(Boolean)
    .sort()
  const [fromDate, setFromDate] = useState(
    () => availableDates[0] ?? today,
  )
  const [toDate, setToDate] = useState(
    () => availableDates.at(-1) ?? today,
  )

  const isInRange = (value) => {
    const date = getDateOnly(value)
    return date && date >= fromDate && date <= toDate
  }

  const rangeShifts = dummyShiftData.filter((shift) =>
    isInRange(shift.work_date),
  )
  const rangeAttendance = dummyAttendanceData.filter((record) =>
    isInRange(record.check_in),
  )
  const rangeRequests = dummyRequestData.filter((request) =>
    isInRange(request.created_at),
  )
  const rangeShiftSwitches = dummyShiftSwitchData.filter((request) =>
    isInRange(request.created_at),
  )
  const pendingRequests = rangeRequests.filter(
    (request) => request.status === 'PENDING',
  )
  const pendingShiftSwitches = rangeShiftSwitches.filter(
    (request) => request.status === 'PENDING',
  )
  const unclassifiedShiftSwitches = rangeShiftSwitches.filter(
    (request) => !request.status,
  )
  const todayShifts = dummyShiftData.filter(
    (shift) => getDateOnly(shift.work_date) === today,
  )
  const todayAttendance = dummyAttendanceData.filter(
    (record) => getDateOnly(record.check_in) === today,
  )
  const todayAttendanceStatuses = todayAttendance.reduce(
    (statuses, record) => {
      const status = record.attendance_status ?? 'UNKNOWN'
      statuses.set(status, (statuses.get(status) ?? 0) + 1)
      return statuses
    },
    new Map(),
  )
  const payrolls = dummyPayrollData.filter(
    (payroll) =>
      payroll.period_start >= fromDate && payroll.period_end <= toDate,
  )
  const recordedWorkingMinutes = rangeAttendance.filter(
    (record) => typeof record.working_minutes === 'number',
  )
  const totalWorkingMinutes = recordedWorkingMinutes.reduce(
    (total, record) => total + record.working_minutes,
    0,
  )
  const recordedOvertimeMinutes = payrolls.filter(
    (payroll) => typeof payroll.total_overtime_minutes === 'number',
  )
  const totalOvertimeMinutes = recordedOvertimeMinutes.reduce(
    (total, payroll) => total + payroll.total_overtime_minutes,
    0,
  )
  const employeeById = new Map(
    dummyEmployeeData.map((employee) => [employee.employee_id, employee]),
  )
  const pendingCount = pendingRequests.length + pendingShiftSwitches.length
  const hasRange = fromDate && toDate && fromDate <= toDate

  const metrics = [
    {
      label: 'Tổng số nhân viên',
      value: dummyEmployeeData.length,
      detail: 'Hồ sơ nhân viên',
      icon: UsersIcon,
    },
    {
      label: 'Ca làm được xếp hôm nay',
      value: todayShifts.length,
      detail: 'Được xếp lịch hôm nay',
      icon: CalendarDaysIcon,
    },
    {
      label: 'Lượt chấm công hôm nay',
      value: todayAttendance.length,
      detail: 'Bản ghi chấm công',
      icon: CalendarCheckIcon,
    },
    {
      label: 'Yêu cầu đang chờ',
      value: pendingCount,
      detail: 'Trong khoảng thời gian đã chọn',
      icon: FileTextIcon,
    },
  ]

  return (
    <div className='animate-fade-in space-y-8'>
      <header className='page-header flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between'>
        <div>
          <h1 className='page-title'>Bảng điều khiển Quản lý</h1>
          <p className='page-subtitle'>
            Tổng quan hoạt động cửa hàng trong khoảng thời gian đã chọn.
          </p>
        </div>
        <div className='grid w-full grid-cols-2 gap-3 sm:w-auto'>
          <label className='text-xs font-medium text-text-secondary'>
            Từ ngày
            <input
              aria-label='Ngày bắt đầu báo cáo'
              type='date'
              value={fromDate}
              max={toDate}
              onChange={(event) => setFromDate(event.target.value)}
              className='mt-1'
            />
          </label>
          <label className='text-xs font-medium text-text-secondary'>
            Đến ngày
            <input
              aria-label='Ngày kết thúc báo cáo'
              type='date'
              value={toDate}
              min={fromDate}
              onChange={(event) => setToDate(event.target.value)}
              className='mt-1'
            />
          </label>
        </div>
      </header>

      <section
        aria-label='Tóm tắt hoạt động'
        className='grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4'
      >
        {metrics.map((metric) => (
          <article
            key={metric.label}
            className='card card-hover flex items-center justify-between gap-4 p-5'
          >
            <div>
              <p className='text-sm font-medium text-text-secondary'>
                {metric.label}
              </p>
              <p className='mt-1 text-2xl font-semibold text-text-primary'>
                {metric.value}
              </p>
              <p className='mt-1 text-xs text-text-secondary'>
                {metric.detail}
              </p>
            </div>
            <metric.icon className='size-11 shrink-0 rounded-xl bg-gold-light p-3 text-brand' />
          </article>
        ))}
      </section>

      <section className='card p-5 sm:p-6'>
        <div className='mb-4'>
          <h2 className='font-semibold text-text-primary'>Tổng quan đội ngũ</h2>
          <p className='mt-1 text-sm text-text-secondary'>
            Thông tin nhân viên trong các hồ sơ hiện có.
          </p>
        </div>
        {dummyEmployeeData.length > 0 ? (
          <div className='overflow-x-auto'>
            <table className='table-modern min-w-[560px]'>
              <thead>
                <tr>
                  <th>Nhân viên</th>
                  <th>Loại nhân viên</th>
                  <th>Ngày bắt đầu</th>
                  <th>Trạng thái làm việc</th>
                </tr>
              </thead>
              <tbody>
                {dummyEmployeeData.map((employee) => (
                  <tr key={employee.employee_id}>
                    <td className='font-medium text-text-primary'>
                      {employee.full_name}
                    </td>
                    <td className='text-text-secondary'>
                      {getEmployeeTypeLabel(employee.employee_type)}
                    </td>
                    <td className='text-text-secondary'>
                      {formatDate(employee.start_date)}
                    </td>
                    <td>
                      <span className='rounded-full bg-background px-2.5 py-1 text-xs text-text-secondary'>
                        {getStatusLabel(employee.employment_status)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className='rounded-lg bg-background px-4 py-8 text-center text-sm text-text-secondary'>
            Chưa có hồ sơ nhân viên.
          </p>
        )}
      </section>

      <div className='grid grid-cols-1 gap-5 xl:grid-cols-2'>
        <section className='card overflow-hidden'>
          <div className='border-b border-border px-5 py-4 sm:px-6'>
            <h2 className='font-semibold text-text-primary'>Lịch làm việc</h2>
            <p className='mt-1 text-sm text-text-secondary'>
              Ca làm từ {formatDate(fromDate)} đến {formatDate(toDate)}.
            </p>
          </div>
          {hasRange && rangeShifts.length > 0 ? (
            <div className='overflow-x-auto'>
              <table className='table-modern min-w-[480px]'>
                <thead>
                  <tr>
                    <th>Nhân viên</th>
                    <th>Ngày</th>
                    <th>Ca làm</th>
                    <th>Trạng thái</th>
                  </tr>
                </thead>
                <tbody>
                  {rangeShifts.map((shift) => (
                    <tr key={shift.shift_id}>
                      <td className='font-medium text-text-primary'>
                        {employeeById.get(shift.employee_id)?.full_name ??
                          'Không tìm thấy nhân viên'}
                      </td>
                      <td className='text-text-secondary'>
                        {formatDate(shift.work_date)}
                      </td>
                      <td className='whitespace-nowrap text-text-secondary'>
                        {formatTime(shift.start_time)}–{formatTime(shift.end_time)}
                      </td>
                      <td>
                        <span
                          className={`rounded-full px-2.5 py-1 text-xs ${getStatusClass(shift.shift_status)}`}
                        >
                          {getStatusLabel(shift.shift_status)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className='px-5 py-8 text-center text-sm text-text-secondary sm:px-6'>
              {hasRange
                ? 'Không có ca làm nào trong khoảng thời gian này.'
                : 'Chọn khoảng ngày hợp lệ để xem ca làm.'}
            </p>
          )}
        </section>

        <section className='card overflow-hidden'>
          <div className='border-b border-border px-5 py-4 sm:px-6'>
            <h2 className='font-semibold text-text-primary'>
              Tổng quan chấm công
            </h2>
            <p className='mt-1 text-sm text-text-secondary'>
              Hôm nay: {todayAttendance.length === 0
                ? 'Chưa có bản ghi chấm công.'
                : [...todayAttendanceStatuses]
                    .map(([status, count]) => `${getStatusLabel(status)}: ${count}`)
                    .join(' · ')}
              {' '}Dữ liệu bên dưới thuộc khoảng thời gian đã chọn.
            </p>
          </div>
          {hasRange && rangeAttendance.length > 0 ? (
            <div className='overflow-x-auto'>
              <table className='table-modern min-w-[520px]'>
                <thead>
                  <tr>
                    <th>Nhân viên</th>
                    <th>Giờ vào</th>
                    <th>Giờ ra</th>
                    <th>Thời gian làm việc</th>
                    <th>Trạng thái</th>
                  </tr>
                </thead>
                <tbody>
                  {rangeAttendance.map((record) => (
                    <tr key={record.attendance_id}>
                      <td className='font-medium text-text-primary'>
                        {employeeById.get(record.employee_id)?.full_name ??
                          'Không tìm thấy nhân viên'}
                      </td>
                      <td className='whitespace-nowrap text-text-secondary'>
                        {formatTime(record.check_in)}
                      </td>
                      <td className='whitespace-nowrap text-text-secondary'>
                        {formatTime(record.check_out)}
                      </td>
                      <td className='whitespace-nowrap text-text-secondary'>
                        {formatMinutes(record.working_minutes)}
                      </td>
                      <td>
                        <span
                          className={`rounded-full px-2.5 py-1 text-xs ${getStatusClass(record.attendance_status)}`}
                        >
                          {getStatusLabel(record.attendance_status)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className='px-5 py-8 text-center text-sm text-text-secondary sm:px-6'>
              {hasRange
                ? 'Không có bản ghi chấm công trong khoảng thời gian này.'
                : 'Chọn khoảng ngày hợp lệ để xem chấm công.'}
            </p>
          )}
        </section>
      </div>

      <section className='card p-5 sm:p-6'>
        <div className='mb-4'>
          <h2 className='font-semibold text-text-primary'>Yêu cầu đang chờ</h2>
          <p className='mt-1 text-sm text-text-secondary'>
            Yêu cầu của nhân viên và đổi ca trong khoảng thời gian đã chọn.
          </p>
        </div>
        {hasRange && (pendingRequests.length > 0 || pendingShiftSwitches.length > 0) ? (
          <div className='space-y-3'>
            {pendingRequests.map((request) => (
              <article
                key={`request-${request.request_id}`}
                className='rounded-lg border border-border p-4'
              >
                <div className='flex flex-wrap items-start justify-between gap-2'>
                  <div>
                    <p className='text-sm font-semibold text-text-primary'>
                      {employeeById.get(request.employee_id)?.full_name ??
                        'Không tìm thấy nhân viên'}
                    </p>
                    <p className='mt-1 text-xs font-medium text-text-secondary'>
                      {getRequestTypeLabel(request.request_type)}
                    </p>
                  </div>
                  <span className='rounded-full bg-gold-light px-2.5 py-1 text-xs font-medium text-brand-dark'>
                    {getStatusLabel(request.status)}
                  </span>
                </div>
                <p className='mt-3 text-sm text-text-secondary'>
                  {request.reason || 'Không có lý do.'}
                </p>
                <p className='mt-2 text-xs text-text-secondary'>
                  Gửi ngày {formatDate(request.created_at)}
                </p>
              </article>
            ))}
            {pendingShiftSwitches.map((request) => (
              <article
                key={`switch-${request.switch_id}`}
                className='rounded-lg border border-border p-4'
              >
                <div className='flex flex-wrap items-start justify-between gap-2'>
                  <p className='text-sm font-semibold text-text-primary'>
                    Yêu cầu đổi ca
                  </p>
                  <span className='rounded-full bg-gold-light px-2.5 py-1 text-xs font-medium text-brand-dark'>
                    {getStatusLabel(request.status)}
                  </span>
                </div>
                <p className='mt-3 text-sm text-text-secondary'>
                  {request.reason || 'Không có lý do.'}
                </p>
                <p className='mt-2 text-xs text-text-secondary'>
                  Gửi ngày {formatDate(request.created_at)}
                </p>
              </article>
            ))}
          </div>
        ) : (
          <p className='rounded-lg bg-background px-4 py-8 text-center text-sm text-text-secondary'>
            {hasRange
              ? 'Không có yêu cầu đang chờ trong khoảng thời gian này.'
              : 'Chọn khoảng ngày hợp lệ để xem yêu cầu.'}
          </p>
        )}
        {hasRange && unclassifiedShiftSwitches.length > 0 && (
          <p className='mt-3 text-xs text-text-secondary'>
            Đã ẩn {unclassifiedShiftSwitches.length} yêu cầu đổi ca vì chưa có trạng thái.
          </p>
        )}
      </section>

      <section>
        <div className='mb-4'>
          <h2 className='font-semibold text-text-primary'>
            Giờ làm việc &amp; làm thêm giờ
          </h2>
          <p className='mt-1 text-sm text-text-secondary'>
            Thời gian chấm công và làm thêm được ghi nhận trong các kỳ lương.
          </p>
        </div>
        <div className='grid grid-cols-1 gap-4 sm:grid-cols-2'>
          <article className='card flex items-center gap-4 p-5'>
            <Clock3Icon className='size-11 shrink-0 rounded-xl bg-gold-light p-3 text-brand' />
            <div>
              <p className='text-sm font-medium text-text-secondary'>
                Thời gian làm việc đã ghi nhận
              </p>
              <p className='mt-1 text-xl font-semibold text-text-primary'>
                {hasRange && recordedWorkingMinutes.length > 0
                  ? formatMinutes(totalWorkingMinutes)
                  : '—'}
              </p>
              <p className='mt-1 text-xs text-text-secondary'>
                Từ bản ghi chấm công trong khoảng thời gian đã chọn
              </p>
            </div>
          </article>
          <article className='card flex items-center gap-4 p-5'>
            <CalendarCheckIcon className='size-11 shrink-0 rounded-xl bg-gold-light p-3 text-brand' />
            <div>
              <p className='text-sm font-medium text-text-secondary'>
                Thời gian làm thêm đã ghi nhận
              </p>
              <p className='mt-1 text-xl font-semibold text-text-primary'>
                {hasRange && recordedOvertimeMinutes.length > 0
                  ? formatMinutes(totalOvertimeMinutes)
                  : '—'}
              </p>
              <p className='mt-1 text-xs text-text-secondary'>
                Từ các kỳ lương đầy đủ trong khoảng thời gian đã chọn
              </p>
            </div>
          </article>
        </div>
      </section>

      <section className='card overflow-hidden'>
        <div className='border-b border-border px-5 py-4 sm:px-6'>
          <div className='flex items-center gap-3'>
            <DollarSignIcon className='size-9 rounded-lg bg-gold-light p-2 text-brand' />
            <div>
              <h2 className='font-semibold text-text-primary'>
                Tổng quan tiền lương
              </h2>
              <p className='mt-1 text-sm text-text-secondary'>
                Các kỳ lương nằm trọn trong khoảng thời gian đã chọn.
              </p>
            </div>
          </div>
        </div>
        {hasRange && payrolls.length > 0 ? (
          <div className='overflow-x-auto'>
            <table className='table-modern min-w-[900px]'>
              <thead>
                <tr>
                  <th>Nhân viên</th>
                  <th>Kỳ lương</th>
                  <th>Thời gian làm việc</th>
                  <th>Làm thêm giờ</th>
                  <th>Lương trước khấu trừ</th>
                  <th>Khoản khấu trừ</th>
                  <th>Lương thực nhận</th>
                  <th>Trạng thái thanh toán</th>
                </tr>
              </thead>
              <tbody>
                {payrolls.map((payroll) => (
                  <tr key={payroll.payroll_id}>
                    <td className='font-medium text-text-primary'>
                      {employeeById.get(payroll.employee_id)?.full_name ??
                        'Không tìm thấy nhân viên'}
                    </td>
                    <td className='whitespace-nowrap text-text-secondary'>
                      {formatDate(payroll.period_start)} –{' '}
                      {formatDate(payroll.period_end)}
                    </td>
                    <td className='whitespace-nowrap text-text-secondary'>
                      {formatMinutes(payroll.total_working_minutes)}
                    </td>
                    <td className='whitespace-nowrap text-text-secondary'>
                      {formatMinutes(payroll.total_overtime_minutes)}
                    </td>
                    <td className='whitespace-nowrap text-text-secondary'>
                      {formatCurrency(payroll.gross_salary)}
                    </td>
                    <td className='whitespace-nowrap text-text-secondary'>
                      {formatCurrency(payroll.total_deductions)}
                    </td>
                    <td className='whitespace-nowrap font-medium text-text-primary'>
                      {formatCurrency(payroll.net_salary)}
                    </td>
                    <td>
                      <span
                        className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs ${getStatusClass(payroll.payment_status)}`}
                      >
                        {getStatusLabel(payroll.payment_status)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className='px-5 py-8 text-center text-sm text-text-secondary sm:px-6'>
            {hasRange
              ? 'Không có kỳ lương đầy đủ trong khoảng thời gian này.'
              : 'Chọn khoảng ngày hợp lệ để xem tiền lương.'}
          </p>
        )}
      </section>
    </div>
  )
}

export default ManagerDashboard
