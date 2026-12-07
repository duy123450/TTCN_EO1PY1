const roleLabels = {
  ADMIN: 'Quản trị viên',
  MANAGER: 'Quản lý',
  EMPLOYEE: 'Nhân viên',
}

const employeeTypeLabels = {
  PART_TIME: 'Bán thời gian',
  FULL_TIME: 'Toàn thời gian',
  unknown: 'Chưa xác định',
}

const requestTypeLabels = {
  LEAVE: 'Nghỉ phép',
  OVERTIME: 'Làm thêm giờ',
  ATTENDANCE_CORRECTION: 'Điều chỉnh chấm công',
  SHIFT_EXCHANGE: 'Trao đổi ca làm',
}

const statusLabels = {
  PENDING: 'Chờ duyệt',
  APPROVED: 'Đã duyệt',
  REJECTED: 'Từ chối',
  ACTIVE: 'Đang hoạt động',
  INACTIVE: 'Ngừng hoạt động',
  LOCKED: 'Đã khóa',
  PRESENT: 'Có mặt',
  CORRECTED: 'Đã điều chỉnh',
  ABSENT: 'Vắng mặt',
  LATE: 'Đi muộn',
  ON_TIME: 'Đúng giờ',
  DRAFT: 'Bản nháp',
  PUBLISHED: 'Đã công bố',
  PAID: 'Đã thanh toán',
  UNPAID: 'Chưa thanh toán',
  FINALIZED: 'Đã chốt',
  ON_LEAVE: 'Đang nghỉ phép',
  RESIGNED: 'Đã nghỉ việc',
  NOT_STARTED: 'Chưa bắt đầu',
  IN_PROGRESS: 'Đang thực hiện',
  PASSED: 'Đạt',
  FAILED: 'Không đạt',
  COMPLETED: 'Hoàn tất',
  CANCELLED: 'Đã hủy',
  DECLINED: 'Đã từ chối',
  ACCEPTED: 'Đã nhận',
  AWAITING_CONFIRMATION: 'Chờ xác nhận',
  ELIGIBLE: 'Đủ điều kiện',
  INELIGIBLE: 'Không đủ điều kiện',
  PROVISIONAL: 'Tạm tính',
  COMPLETE: 'Đầy đủ',
  INCOMPLETE: 'Chưa đầy đủ',
  VALID: 'Hợp lệ',
  AVAILABLE: 'Có sẵn',
  UNAVAILABLE: 'Không khả dụng',
  SUBMITTED: 'Đã gửi',
  REQUESTED: 'Đã yêu cầu',
  OPEN: 'Đang mở',
  UNKNOWN: 'Chưa xác định',
  OFF: 'Nghỉ',
}

const apiErrorTranslations = {
  'Invalid username or password': 'Tên đăng nhập hoặc mật khẩu không chính xác.',
  'Username and password are required': 'Vui lòng nhập tên đăng nhập và mật khẩu.',
  'Username is already in use': 'Tên đăng nhập đã được sử dụng.',
  'Insufficient permissions': 'Bạn không có quyền thực hiện thao tác này.',
  'Authentication token is required': 'Vui lòng đăng nhập để tiếp tục.',
  'Invalid or expired authentication token': 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.',
  'Authentication is required': 'Vui lòng đăng nhập để tiếp tục.',
  'Employee profile was not found': 'Không tìm thấy hồ sơ nhân viên.',
  'Employee record not found': 'Không tìm thấy hồ sơ nhân viên.',
  'Employee profile not found': 'Không tìm thấy hồ sơ nhân viên.',
  'Employee not found': 'Không tìm thấy nhân viên.',
  'Manager account not found': 'Không tìm thấy tài khoản quản lý.',
  'Account already has the requested status': 'Tài khoản đã ở trạng thái này.',
  'Invalid account status transition': 'Không thể chuyển tài khoản sang trạng thái này.',
  'Invalid employee ID': 'Mã nhân viên không hợp lệ.',
  'Invalid attendance check-in data': 'Thông tin chấm công vào không hợp lệ.',
  'Check-out does not accept request fields': 'Yêu cầu chấm công ra không được chứa dữ liệu bổ sung.',
  'Invalid attendance filters': 'Bộ lọc chấm công không hợp lệ.',
  'Invalid attendance correction request': 'Yêu cầu điều chỉnh chấm công không hợp lệ.',
  'Invalid correction request filters': 'Bộ lọc yêu cầu điều chỉnh không hợp lệ.',
  'Invalid correction request ID': 'Mã yêu cầu điều chỉnh không hợp lệ.',
  'Invalid rejection reason': 'Lý do từ chối không hợp lệ.',
  'Correction request not found': 'Không tìm thấy yêu cầu điều chỉnh chấm công.',
  'This correction request is no longer pending': 'Yêu cầu điều chỉnh này không còn ở trạng thái chờ duyệt.',
  'You cannot review your own correction request': 'Bạn không thể duyệt yêu cầu điều chỉnh của chính mình.',
  'Invalid overtime request': 'Yêu cầu làm thêm giờ không hợp lệ.',
  'Invalid overtime request filters': 'Bộ lọc yêu cầu làm thêm giờ không hợp lệ.',
  'Invalid overtime request ID': 'Mã yêu cầu làm thêm giờ không hợp lệ.',
  'Invalid overtime approval': 'Thông tin duyệt làm thêm giờ không hợp lệ.',
  'Invalid overtime rejection': 'Thông tin từ chối làm thêm giờ không hợp lệ.',
  'Enter a valid overtime interval with end later than start': 'Vui lòng chọn khoảng thời gian làm thêm hợp lệ, thời gian kết thúc phải sau thời gian bắt đầu.',
  'Overtime must be entirely outside assigned shifts': 'Thời gian làm thêm không được trùng với ca làm đã phân công.',
  'Overtime request was not found': 'Không tìm thấy yêu cầu làm thêm giờ.',
  'Overtime request has already been processed': 'Yêu cầu làm thêm giờ đã được xử lý.',
  'Managers cannot review their own overtime requests': 'Quản lý không thể duyệt yêu cầu làm thêm giờ của chính mình.',
  'Invalid leave request': 'Yêu cầu nghỉ phép không hợp lệ.',
  'Invalid leave request filters': 'Bộ lọc yêu cầu nghỉ phép không hợp lệ.',
  'Invalid leave request ID': 'Mã yêu cầu nghỉ phép không hợp lệ.',
  'Leave request was not found': 'Không tìm thấy yêu cầu nghỉ phép.',
  'Leave request has already been processed': 'Yêu cầu nghỉ phép đã được xử lý.',
  'Invalid shift ID': 'Mã ca làm không hợp lệ.',
  'Shift not found': 'Không tìm thấy ca làm.',
  'Shifts can only be assigned to active employees': 'Chỉ có thể phân ca cho nhân viên đang hoạt động.',
  'The shift overlaps an existing non-cancelled shift': 'Ca làm bị trùng với một ca khác chưa bị hủy.',
  'The shift changed while being edited. Please reload and try again.': 'Ca làm đã thay đổi trong lúc chỉnh sửa. Vui lòng tải lại trang và thử lại.',
  'Published shifts can only be moved to a published week': 'Chỉ có thể chuyển ca đã công bố sang tuần đã công bố.',
  'Invalid shift exchange request': 'Yêu cầu trao đổi ca không hợp lệ.',
  'Shift exchange request not found': 'Không tìm thấy yêu cầu trao đổi ca.',
  'Shift exchange request has already been processed': 'Yêu cầu trao đổi ca đã được xử lý.',
  'You cannot volunteer for your own shift exchange request': 'Bạn không thể đăng ký nhận thay yêu cầu của chính mình.',
  'Replacement interval must be within the requested interval': 'Khoảng thời gian nhận thay phải nằm trong khoảng thời gian được yêu cầu.',
  'Replacement interval overlaps an existing shift': 'Khoảng thời gian nhận thay bị trùng với ca làm hiện có.',
  'A shift exchange volunteer already claimed this interval': 'Khoảng thời gian này đã có nhân viên đăng ký nhận thay.',
  'Shift exchange confirmation is required': 'Cần xác nhận trao đổi ca.',
}

const payrollTextTranslations = {
  'An effective-dated hourly-rate record is missing a valid selector, rate, or date range.':
    'Bản ghi mức lương theo giờ có hiệu lực chưa có tiêu chí, mức lương hoặc khoảng ngày hợp lệ.',
  'A valid employee start date and probation duration are required to select the applicable hourly rate.':
    'Cần có ngày bắt đầu làm việc và thời gian thử việc hợp lệ để xác định mức lương theo giờ áp dụng.',
  'The configured probation hourly rate is invalid or missing.':
    'Mức lương theo giờ trong thời gian thử việc chưa được cấu hình hoặc không hợp lệ.',
  'A holiday calendar with verified date entries is required.':
    'Cần có lịch ngày lễ với các ngày đã được xác minh.',
  'gregorian dates for the lunar holidays have not been verified.':
    'Ngày dương lịch của các ngày lễ âm lịch chưa được xác minh.',
  'Gregorian dates for the lunar holidays have not been verified.':
    'Ngày dương lịch của các ngày lễ âm lịch chưa được xác minh.',
  'The holiday calendar is incomplete; unresolved holidays may be excluded.':
    'Lịch ngày lễ chưa đầy đủ; các ngày lễ chưa được xác minh có thể bị loại trừ.',
  'A holiday entry has an invalid date, category, name, or multiplier and was not applied.':
    'Một mục ngày lễ có ngày, danh mục, tên hoặc hệ số không hợp lệ nên chưa được áp dụng.',
  'An attendance record has no valid local check-in timestamp.':
    'Bản ghi chấm công không có thời điểm chấm công vào hợp lệ theo giờ địa phương.',
  'An open attendance record was excluded; no checkout time or duration was inferred.':
    'Bản ghi chấm công chưa kết thúc đã bị loại trừ; không suy đoán giờ ra hoặc thời lượng làm việc.',
  'An attendance interval has an invalid or non-positive duration and was excluded.':
    'Một khoảng chấm công có thời lượng không hợp lệ hoặc không dương nên đã bị loại trừ.',
  'Recorded working_minutes differs from the timestamp duration; timestamps were used.':
    'Số phút làm việc đã ghi nhận không khớp với thời lượng theo dấu thời gian; hệ thống sử dụng dấu thời gian.',
  'Invalid working_minutes was ignored; timestamps were used.':
    'Số phút làm việc không hợp lệ đã bị bỏ qua; hệ thống sử dụng dấu thời gian.',
  'Attendance outside the employee employment dates was excluded.':
    'Bản ghi chấm công nằm ngoài thời gian làm việc của nhân viên đã bị loại trừ.',
  'Overlapping attendance intervals were merged so each instant is counted once.':
    'Các khoảng chấm công chồng lấn đã được gộp để mỗi thời điểm chỉ được tính một lần.',
  'Overtime without APPROVED status was excluded.':
    'Thời gian làm thêm chưa ở trạng thái đã duyệt đã bị loại trừ.',
  'Approved overtime requires an approving manager and a valid approval timestamp.':
    'Thời gian làm thêm đã duyệt cần có quản lý phê duyệt và thời điểm phê duyệt hợp lệ.',
  'The confirmed overtime record is not linked to an OVERTIME request.':
    'Bản ghi làm thêm giờ đã xác nhận không được liên kết với yêu cầu làm thêm giờ.',
  'The overtime record links to a request for another employee or request type.':
    'Bản ghi làm thêm giờ được liên kết với yêu cầu của nhân viên khác hoặc loại yêu cầu khác.',
  'Approved overtime requires positive manager-confirmed minutes.':
    'Thời gian làm thêm đã duyệt cần có số phút dương được quản lý xác nhận.',
  'Manager-confirmed overtime minutes are available, but no confirmed interval exists to assign them to a payroll date, rate, or holiday. They were excluded from monthly overtime pay.':
    'Đã có số phút làm thêm được quản lý xác nhận nhưng chưa có khoảng thời gian cụ thể để gán vào ngày tính lương, mức lương hoặc ngày lễ. Khoản này đã bị loại khỏi tiền làm thêm tháng.',
  'The supplied overtime interval does not match the manager-confirmed minutes; no payroll interval was inferred.':
    'Khoảng thời gian làm thêm đã cung cấp không khớp với số phút quản lý xác nhận; không suy đoán khoảng thời gian tính lương.',
  'Approved overtime outside the employee employment dates was excluded.':
    'Thời gian làm thêm đã duyệt nhưng nằm ngoài thời gian làm việc của nhân viên đã bị loại trừ.',
  'An overtime request has invalid requested timestamps; it was not treated as actual work.':
    'Yêu cầu làm thêm giờ có dấu thời gian không hợp lệ nên không được tính là thời gian làm việc thực tế.',
  'An approved overtime request has no linked manager-confirmed actual overtime record.':
    'Yêu cầu làm thêm giờ đã duyệt không có bản ghi thời gian làm thêm thực tế được quản lý xác nhận.',
  'A submitted overtime request is not proof of actual overtime and was excluded.':
    'Yêu cầu làm thêm giờ đã gửi không chứng minh thời gian làm thêm thực tế nên đã bị loại trừ.',
  'Overlapping approved overtime records were merged so each instant is counted once.':
    'Các bản ghi làm thêm giờ đã duyệt bị chồng lấn đã được gộp để mỗi thời điểm chỉ được tính một lần.',
  'Employment records require a unique employee_id.':
    'Mỗi hồ sơ làm việc phải có mã nhân viên riêng biệt.',
  'Employee records require unique employee_id values.':
    'Mỗi hồ sơ nhân viên phải có mã nhân viên riêng biệt.',
  'No employment supplement exists for this employee.':
    'Không có thông tin bổ sung về quá trình làm việc của nhân viên này.',
  'A valid employee start date and employment end date are required.':
    'Cần có ngày bắt đầu và ngày kết thúc làm việc hợp lệ.',
  'Employment end date precedes the employee start date.':
    'Ngày kết thúc làm việc trước ngày bắt đầu làm việc của nhân viên.',
  'An employment supplement references an employee absent from the employee list.':
    'Thông tin bổ sung về quá trình làm việc tham chiếu đến nhân viên không có trong danh sách.',
  'A monthly revenue record has an invalid amount or update timestamp.':
    'Bản ghi doanh thu tháng có số tiền hoặc thời điểm cập nhật không hợp lệ.',
  'A valid KPI threshold and pool rate are required.':
    'Cần có ngưỡng KPI và tỷ lệ quỹ KPI hợp lệ.',
  'Violation records are unavailable.':
    'Không có dữ liệu vi phạm.',
  'A non-qualifying violation has an invalid date; it did not affect bonus eligibility.':
    'Ngày của một vi phạm không đủ điều kiện không hợp lệ; vi phạm này không ảnh hưởng đến điều kiện nhận thưởng.',
  'An unapproved violation cannot disqualify the responsibility bonus; eligibility remains incomplete.':
    'Vi phạm chưa được duyệt không thể làm mất điều kiện nhận thưởng trách nhiệm; trạng thái đủ điều kiện vẫn chưa xác định.',
  'A violation without an explicit qualification flag cannot determine responsibility-bonus eligibility.':
    'Không thể xác định điều kiện nhận thưởng trách nhiệm nếu vi phạm không có cờ đủ điều kiện rõ ràng.',
  'A qualifying violation has an invalid date; responsibility-bonus eligibility is incomplete.':
    'Vi phạm đủ điều kiện có ngày không hợp lệ; chưa thể xác định điều kiện nhận thưởng trách nhiệm.',
  'A qualifying violation has no manager recorder and cannot disqualify the bonus.':
    'Vi phạm đủ điều kiện không có thông tin quản lý ghi nhận nên không thể làm mất điều kiện nhận thưởng.',
  'A qualifying violation has no reason; responsibility-bonus eligibility is incomplete.':
    'Vi phạm đủ điều kiện không có lý do; chưa thể xác định điều kiện nhận thưởng trách nhiệm.',
  'A qualifying manager-recorded violation occurred during the payroll month.':
    'Có vi phạm đủ điều kiện do quản lý ghi nhận trong tháng tính lương.',
  'One or more violation records are incomplete.':
    'Một hoặc nhiều hồ sơ vi phạm chưa đầy đủ.',
  'Responsibility-bonus configuration is unavailable.':
    'Chưa có cấu hình thưởng trách nhiệm.',
  'No qualifying manager-recorded violation was found for the payroll month.':
    'Không tìm thấy vi phạm đủ điều kiện do quản lý ghi nhận trong tháng tính lương.',
  'A penalty without payroll_month was excluded.':
    'Khoản phạt không có tháng tính lương đã bị loại trừ.',
  'A penalty without APPROVED status was excluded.':
    'Khoản phạt chưa ở trạng thái đã duyệt đã bị loại trừ.',
  'A uniform deduction was excluded by policy.':
    'Khoản khấu trừ đồng loạt đã bị loại trừ theo chính sách.',
  'An approved penalty requires an explicit non-uniform flag, manager recorder and approver, valid amount, reason, violation date, and approval timestamp.':
    'Khoản phạt đã duyệt cần có cờ không áp dụng đồng loạt, người quản lý ghi nhận và phê duyệt, số tiền hợp lệ, lý do, ngày vi phạm và thời điểm phê duyệt.',
  'Preview data can verify manager identifiers and approval timestamps, but cannot verify that approvers hold manager roles.':
    'Dữ liệu xem trước có thể xác minh mã quản lý và thời điểm phê duyệt nhưng không thể xác minh người phê duyệt có vai trò quản lý hay không.',
  'The configured payday must be a real calendar date in the month following payroll.':
    'Ngày thanh toán đã cấu hình phải là ngày hợp lệ trong tháng sau kỳ tính lương.',
  'A positive final rounding unit is required.':
    'Đơn vị làm tròn cuối cùng phải là số dương.',
  'Approved overtime overlapping attendance was not paid a second time.':
    'Thời gian làm thêm đã duyệt bị trùng với chấm công không được tính lương lần thứ hai.',
  'Holiday totals are informational subtotals; hourlyAttendancePay and approvedAdditionalOvertimePay already include the applicable premiums.':
    'Tổng ngày lễ chỉ để tham khảo; tiền lương chấm công và tiền làm thêm đã duyệt đã bao gồm các khoản phụ cấp tương ứng.',
  'A valid employee start_date is required to evaluate 13th-month seniority.':
    'Cần có ngày bắt đầu làm việc hợp lệ để tính thâm niên nhận lương tháng 13.',
  'No 13th-month seniority tier matches the configured boundaries.':
    'Không có mức thâm niên lương tháng 13 nào khớp với ngưỡng đã cấu hình.',
}

const getLabel = (value, labels, fallback = '—') => {
  if (typeof value !== 'string' || value.length === 0) return fallback
  return labels[value] ?? value.replaceAll('_', ' ')
}

export const getRoleLabel = (value) => getLabel(value, roleLabels, '')

export const getEmployeeTypeLabel = (value) =>
  getLabel(value, employeeTypeLabels)

export const getRequestTypeLabel = (value) =>
  getLabel(value, requestTypeLabels)

export const getStatusLabel = (value) => getLabel(value, statusLabels)

export const getPayrollDisplayText = (value) => {
  if (typeof value !== 'string') return value
  const hourlyRateUnavailable = value.match(
    /^No official hourly rate is available for employee type (.+)\.$/,
  )
  if (hourlyRateUnavailable) {
    return `Chưa có mức lương theo giờ chính thức cho nhân viên ${getEmployeeTypeLabel(hourlyRateUnavailable[1]).toLowerCase()}.`
  }
  const responsibilityBonusUnavailable = value.match(
    /^No valid responsibility bonus is configured for (.+) employees\.$/,
  )
  if (responsibilityBonusUnavailable) {
    return `Chưa cấu hình mức thưởng trách nhiệm hợp lệ cho nhân viên ${getEmployeeTypeLabel(responsibilityBonusUnavailable[1]).toLowerCase()}.`
  }
  const dynamicTranslations = [
    [
      /^Attendance before the employee start date cannot be assigned a rate\.$/,
      () => 'Không thể áp dụng mức lương cho thời gian chấm công trước ngày nhân viên bắt đầu làm việc.',
    ],
    [
      /^Overlapping effective hourly rates conflict for (.+)\.$/,
      ([, date]) => `Các mức lương theo giờ có hiệu lực bị xung đột vào ngày ${date}.`,
    ],
    [
      /^Multiple effective hourly-rate records apply on (.+); their shared rate was used\.$/,
      ([, date]) => `Có nhiều mức lương theo giờ áp dụng vào ngày ${date}; hệ thống đã sử dụng mức chung.`,
    ],
    [
      /^An effective rate conflicts with the confirmed probation rate on (.+)\.$/,
      ([, date]) => `Mức lương có hiệu lực vào ngày ${date} không khớp với mức lương thử việc đã xác nhận.`,
    ],
    [
      /^The holiday calendar is for (\d{4}), not payroll year (\d{4})\.$/,
      ([, calendarYear, payrollYear]) => `Lịch ngày lễ áp dụng cho năm ${calendarYear}, không phải năm tính lương ${payrollYear}.`,
    ],
    [
      /^Conflicting holiday entries exist for (.+); no multiplier was applied\.$/,
      ([, date]) => `Có mục ngày lễ xung đột vào ngày ${date}; không áp dụng hệ số.`,
    ],
    [
      /^Duplicate holiday entries exist for (.+); the date was counted once\.$/,
      ([, date]) => `Các mục ngày lễ bị trùng vào ngày ${date}; ngày này chỉ được tính một lần.`,
    ],
    [
      /^One or more unresolved lunar holidays could fall in payroll month (.+); no Gregorian date was inferred\.$/,
      ([, month]) => `Một hoặc nhiều ngày lễ âm lịch chưa xác định có thể rơi vào tháng tính lương ${month}; hệ thống không suy đoán ngày dương lịch.`,
    ],
    [
      /^No holiday multiplier was applied on (.+) because the calendar entries conflict\.$/,
      ([, date]) => `Không áp dụng hệ số ngày lễ vào ngày ${date} do các mục trong lịch bị xung đột.`,
    ],
    [
      /^No revenue record is available for (.+)\.$/,
      ([, month]) => `Không có dữ liệu doanh thu cho tháng ${month}.`,
    ],
    [
      /^The latest revenue records conflict for (.+)\.$/,
      ([, month]) => `Các bản ghi doanh thu mới nhất của tháng ${month} bị xung đột.`,
    ],
    [
      /^Multiple revenue records exist for (.+); the latest update was used\.$/,
      ([, month]) => `Có nhiều bản ghi doanh thu trong tháng ${month}; hệ thống đã sử dụng bản cập nhật mới nhất.`,
    ],
  ]
  for (const [pattern, translate] of dynamicTranslations) {
    const match = value.match(pattern)
    if (match) return translate(match)
  }
  const missingSource = value.match(
    /^(.+) must be provided as an array; related payroll amounts are unavailable\.$/,
  )
  if (missingSource) {
    return `${missingSource[1]} phải là danh sách; các khoản lương liên quan chưa có dữ liệu.`
  }
  return payrollTextTranslations[value] ?? value
}

export const getUserFacingApiError = (error, fallback) => {
  const message = error?.response?.data?.message ?? error?.message
  if (typeof message !== 'string' || message.trim() === '') return fallback
  const normalizedMessage = message.trim()
  if (apiErrorTranslations[normalizedMessage]) {
    return apiErrorTranslations[normalizedMessage]
  }
  if (/[ăâđêôơưáàảãạấầẩẫậắằẳẵặéèẻẽẹếềểễệíìỉĩịóòỏõọốồổỗộớờởỡợúùủũụứừửữựýỳỷỹỵ]/i.test(normalizedMessage)) {
    return normalizedMessage
  }
  return fallback
}
