import PayrollWarnings from './PayrollWarnings'
import {
  getPayrollDisplayText,
  getStatusLabel,
} from '../../utils/uiText'

const formatCurrency = (amount) =>
  typeof amount === 'number' && Number.isFinite(amount)
    ? new Intl.NumberFormat('vi-VN', {
        style: 'currency',
        currency: 'VND',
        maximumFractionDigits: 0,
      }).format(amount)
    : 'Không có dữ liệu'

const formatHours = (minutes) =>
  typeof minutes === 'number' && Number.isFinite(minutes)
    ? `${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 }).format(minutes / 60)} giờ`
    : 'Không có dữ liệu'

const PayrollEmployeeDetails = ({
  employee,
  employeePayroll,
  thirteenthMonthBonus,
  warnings,
}) => (
  <section className='space-y-4'>
    <article className='card overflow-hidden'>
      <div className='flex flex-col gap-2 border-b border-border px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6'>
        <div>
          <h2 className='font-semibold text-text-primary'>
            Chi tiết tiền lương của {employee.full_name}
          </h2>
          <p className='mt-1 text-sm text-text-secondary'>
            {employee.employee_type === 'PART_TIME'
              ? 'Bán thời gian'
              : employee.employee_type === 'FULL_TIME'
                ? 'Toàn thời gian'
                : 'Chưa có loại nhân viên'}
          </p>
        </div>
        {employeePayroll && (
          <PayrollStatus employeePayroll={employeePayroll} />
        )}
      </div>

      {employeePayroll ? (
        <div className='space-y-6 p-4 sm:p-6'>
          {employeePayroll.isProvisional && (
            <p className='rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950'>
              Kết quả tiền lương này là tạm tính. Các khoản chưa có dữ liệu
              không được xem là bằng không và không dùng như mức lương chính thức.
            </p>
          )}

          <dl className='grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3'>
            <Metric
              label='Giờ chấm công'
              value={formatHours(
                employeePayroll.attendanceMinutes ??
                  employeePayroll.knownAttendanceMinutes,
              )}
              note={
                employeePayroll.attendanceMinutes == null &&
                employeePayroll.knownAttendanceMinutes != null
                  ? 'Chỉ gồm dữ liệu đã biết; dữ liệu chấm công chưa đầy đủ'
                  : undefined
              }
            />
            <Metric
              label='Làm thêm giờ đã được quản lý xác nhận (toàn bộ yêu cầu đã tải)'
              value={
                typeof employeePayroll.managerConfirmedOvertimeMinutes ===
                'number'
                  ? `${employeePayroll.managerConfirmedOvertimeMinutes} phút`
                  : 'Không có dữ liệu'
              }
              note='Chỉ thể hiện thời lượng; chưa phân bổ vào tháng tính lương hoặc tiền lương.'
            />
            <Metric
              label='Làm thêm giờ bổ sung đã duyệt'
              value={formatHours(
                employeePayroll.approvedAdditionalOvertimeMinutes ??
                  employeePayroll.knownApprovedAdditionalOvertimeMinutes,
              )}
              note={
                employeePayroll.approvedAdditionalOvertimeMinutes == null &&
                employeePayroll.knownApprovedAdditionalOvertimeMinutes != null
                  ? 'Chỉ gồm dữ liệu đã biết; dữ liệu làm thêm giờ chưa đầy đủ'
                  : undefined
              }
            />
            <Metric
              label='Lương chấm công, bao gồm phụ cấp ngày lễ'
              value={formatCurrency(employeePayroll.hourlyAttendancePay)}
            />
            <Metric
              label='Lương làm thêm đã duyệt, bao gồm phụ cấp'
              value={formatCurrency(
                employeePayroll.approvedAdditionalOvertimePay,
              )}
            />
            <Metric
              label='Lương theo mức thử việc'
              value={formatCurrency(employeePayroll.probationPay)}
            />
            <Metric
              label='Lương theo mức chính thức'
              value={formatCurrency(employeePayroll.officialRatePay)}
            />
            <Metric
              label='Thưởng trách nhiệm'
              value={formatCurrency(employeePayroll.responsibilityBonus.amount)}
              note={employeePayroll.responsibilityBonus.eligible == null
                ? 'Chưa có thông tin điều kiện'
                : employeePayroll.responsibilityBonus.eligible
                  ? 'Đủ điều kiện'
                  : 'Không đủ điều kiện'}
            />
            <Metric
              label='Thưởng KPI'
              value={formatCurrency(employeePayroll.kpiBonus.amount)}
              note='Chỉ gồm phần của nhân viên này'
            />
            <Metric
              label='Tổng lương trước khấu trừ'
              value={formatCurrency(
                employeePayroll.grossAmountBeforeDeductions,
              )}
            />
            <Metric
              label='Khoản khấu trừ đã duyệt'
              value={formatCurrency(
                employeePayroll.totalApprovedDeductions,
              )}
            />
            <Metric
              label='Tổng thực nhận trong tháng'
              value={formatCurrency(employeePayroll.finalPayableAmount)}
              emphasis
            />
          </dl>

          <div className='grid grid-cols-1 gap-6 lg:grid-cols-2'>
            <section>
              <h3 className='font-semibold text-text-primary'>
                Điều kiện nhận thưởng trách nhiệm
              </h3>
              <p className='mt-2 text-sm text-text-secondary'>
                {getPayrollDisplayText(
                  employeePayroll.responsibilityBonus.reason,
                )}
              </p>
            </section>

            <section>
              <h3 className='font-semibold text-text-primary'>
                Chi tiết khoản khấu trừ đã duyệt
              </h3>
              {employeePayroll.approvedPenaltyDeductions.length > 0 ? (
                <ul className='mt-2 divide-y divide-border'>
                  {employeePayroll.approvedPenaltyDeductions.map(
                    (deduction, index) => (
                      <li
                        key={`${deduction.violationDate}-${index}`}
                        className='flex flex-col gap-1 py-2 text-sm sm:flex-row sm:justify-between'
                      >
                        <span className='text-text-secondary'>
                          {deduction.reason} · {deduction.violationDate}
                        </span>
                        <span className='font-medium text-text-primary'>
                          {formatCurrency(deduction.amount)}
                        </span>
                      </li>
                    ),
                  )}
                </ul>
              ) : (
                <p className='mt-2 text-sm text-text-secondary'>
                  {employeePayroll.totalApprovedDeductions === 0
                    ? 'Chưa ghi nhận khoản khấu trừ nào được duyệt.'
                    : 'Chưa có chi tiết hợp lệ về khoản khấu trừ đã duyệt.'}
                </p>
              )}
            </section>
          </div>
        </div>
      ) : (
        <p className='p-5 text-sm text-text-secondary'>
          Không có kết quả tiền lương tháng của nhân viên này trong kỳ đã chọn.
        </p>
      )}
    </article>

    {warnings.length > 0 && (
      <PayrollWarnings
        warnings={warnings}
        title={`Cảnh báo tiền lương của ${employee.full_name}`}
      />
    )}

    {thirteenthMonthBonus && (
      <article className='card p-4 sm:p-5'>
        <h3 className='font-semibold text-text-primary'>
          Tính riêng lương tháng 13
        </h3>
        <p className='mt-1 text-sm text-text-secondary'>
          Tính cho năm {thirteenthMonthBonus.year}; khoản chi trả riêng này
          không nằm trong bảng lương tháng.
        </p>
        <dl className='mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3'>
          <Metric
            label='Trạng thái'
            value={getStatusLabel(thirteenthMonthBonus.status)}
          />
          <Metric
            label='Thâm niên tính đến ngày 31 tháng 12'
            value={
              thirteenthMonthBonus.seniorityMonths == null
                ? 'Không có dữ liệu'
                : `${thirteenthMonthBonus.seniorityMonths} tháng`
            }
          />
          <Metric
            label='Khoản tiền riêng sau khi làm tròn'
            value={formatCurrency(thirteenthMonthBonus.roundedAmount)}
          />
        </dl>
        {thirteenthMonthBonus.warnings.length > 0 && (
          <div className='mt-4'>
            <PayrollWarnings
              warnings={thirteenthMonthBonus.warnings}
              title='Cảnh báo tính lương tháng 13'
            />
          </div>
        )}
      </article>
    )}
  </section>
)

const Metric = ({ label, value, note, emphasis = false }) => (
  <div className='rounded-lg border border-border bg-background/50 p-3'>
    <dt className='text-xs font-medium text-text-secondary'>{label}</dt>
    <dd
      className={`mt-1 break-words ${
        emphasis
          ? 'text-lg font-semibold text-text-primary'
          : 'font-medium text-text-primary'
      }`}
    >
      {value}
    </dd>
    {note && <p className='mt-1 text-xs text-text-secondary'>{note}</p>}
  </div>
)

const PayrollStatus = ({ employeePayroll }) => (
  <span
    className={`inline-flex w-fit whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${
      employeePayroll.isProvisional
        ? 'bg-amber-50 text-amber-800'
        : 'bg-emerald-50 text-emerald-800'
    }`}
  >
    {employeePayroll.isProvisional ? 'Tạm tính' : 'Đủ dữ liệu'}
  </span>
)

export default PayrollEmployeeDetails
