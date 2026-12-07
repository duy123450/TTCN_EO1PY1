import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Loader2Icon } from 'lucide-react'
import {
  employeeCreateSchema,
  employeeUpdateSchema,
} from '../schemas/employeeSchema'

const vietnamDateFormatter = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

const formatDateForInput = (value) => {
  if (value == null) {
    return ''
  }

  const rawValue = value instanceof Date ? value : String(value).trim()
  if (!rawValue) {
    return ''
  }

  if (typeof rawValue === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rawValue)) {
    return rawValue
  }

  const date = rawValue instanceof Date ? rawValue : new Date(rawValue)
  if (Number.isNaN(date.getTime())) {
    return ''
  }

  const parts = Object.fromEntries(
    vietnamDateFormatter
      .formatToParts(date)
      .filter(({ type }) => type !== 'literal')
      .map(({ type, value: partValue }) => [type, partValue]),
  )

  return `${parts.year}-${parts.month}-${parts.day}`
}

const getInitialFormValues = (employee) => ({
  full_name: employee?.full_name ?? '',
  phone: employee?.phone ?? '',
  date_of_birth: formatDateForInput(employee?.date_of_birth),
  employee_type: employee?.employee_type ?? '',
  start_date: formatDateForInput(employee?.start_date),
  employment_status: employee?.employment_status ?? '',
  probation_status: employee?.probation_status ?? '',
})

const EmployeeForm = ({ initData, onSuccess, onCancel }) => {
  const navigate = useNavigate()
  const [loading, setLoading] = useState(false)
  const [validationState, setValidationState] = useState(() => ({
    employee: initData,
    errors: {},
  }))
  const validationErrors =
    validationState.employee === initData ? validationState.errors : {}
  const setValidationErrors = (nextErrors) => {
    setValidationState((currentState) => {
      const currentErrors =
        currentState.employee === initData ? currentState.errors : {}
      return {
        employee: initData,
        errors:
          typeof nextErrors === 'function'
            ? nextErrors(currentErrors)
            : nextErrors,
      }
    })
  }
  const [formState, setFormState] = useState(() => ({
    employee: initData,
    values: getInitialFormValues(initData),
  }))
  const formValues =
    formState.employee === initData
      ? formState.values
      : getInitialFormValues(initData)
  const submittingRef = useRef(false)
  const isEditMode = !!initData

  const handleFieldChange = (event) => {
    const { name, value } = event.target
    setFormState({
      employee: initData,
      values: { ...formValues, [name]: value },
    })
    setValidationErrors((currentErrors) => {
      if (!currentErrors[name]) {
        return currentErrors
      }
      const nextErrors = { ...currentErrors }
      delete nextErrors[name]
      return nextErrors
    })
  }

  const clearFieldError = (fieldName) => {
    setValidationErrors((currentErrors) => {
      if (!currentErrors[fieldName]) {
        return currentErrors
      }
      const nextErrors = { ...currentErrors }
      delete nextErrors[fieldName]
      return nextErrors
    })
  }

  const getValidationErrors = (issues) =>
    issues.reduce((errors, issue) => {
      const field = issue.path[0]
      if (typeof field === 'string' && !errors[field]) {
        errors[field] = issue.message
      }
      return errors
    }, {})

  const renderFieldError = (fieldName) =>
    validationErrors[fieldName] ? (
      <p role='alert' className='mt-1 text-xs text-rose-700'>
        {validationErrors[fieldName]}
      </p>
    ) : null

  const employeeSchema = isEditMode
    ? employeeUpdateSchema
    : employeeCreateSchema

  const validateEmployeeData = (employeeData) => {
    const result = employeeSchema.safeParse(employeeData)
    if (!result.success) {
      setValidationErrors(getValidationErrors(result.error.issues))
      return null
    }

    setValidationErrors({})
    return result.data
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (submittingRef.current) {
      return
    }

    const formData = new FormData(e.currentTarget)
    const employeeData = isEditMode
      ? {
          full_name: formValues.full_name.trim(),
          phone: formValues.phone.trim(),
          date_of_birth: formValues.date_of_birth || null,
          employee_type: formValues.employee_type,
          start_date: formValues.start_date,
          ...(formValues.employment_status && {
            employment_status: formValues.employment_status,
          }),
          ...(formValues.probation_status && {
            probation_status: formValues.probation_status,
          }),
        }
      : {
          username: formData.get('username').trim(),
          password: formData.get('password'),
          full_name: formValues.full_name.trim(),
          phone: formValues.phone.trim(),
          date_of_birth: formValues.date_of_birth || null,
          employee_type: formValues.employee_type,
          start_date: formValues.start_date,
        }

    const validatedEmployeeData = validateEmployeeData(employeeData)
    if (!validatedEmployeeData) {
      return
    }

    submittingRef.current = true
    setLoading(true)
    try {
      await onSuccess?.(validatedEmployeeData)
    } finally {
      submittingRef.current = false
      setLoading(false)
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className='space-y-6 max-w-3xl animate-fade-in'
    >
      <div className='card p-5 sm:p-6'>
        <h3 className='font-medium mb-6 pb-4 border-b border-border'>
          Thông tin cá nhân
        </h3>
        <div className='grid grid-cols-1 sm:grid-cols-2 gap-5 text-sm text-text-secondary'>
          {!isEditMode && (
            <>
              <div>
                <label className='block mb-2' htmlFor='username'>
                  Tên đăng nhập
                </label>
                <input
                  id='username'
                  name='username'
                  required
                  maxLength={50}
                  autoComplete='username'
                  onChange={() => clearFieldError('username')}
                  aria-invalid={Boolean(validationErrors.username)}
                />
                {renderFieldError('username')}
              </div>
              <div>
                <label className='block mb-2' htmlFor='password'>
                  Mật khẩu
                </label>
                <input
                  id='password'
                  name='password'
                  type='password'
                  required
                  autoComplete='new-password'
                  onChange={() => clearFieldError('password')}
                  aria-invalid={Boolean(validationErrors.password)}
                />
                {renderFieldError('password')}
              </div>
            </>
          )}
          <div className='sm:col-span-2'>
            <label className='block mb-2' htmlFor='full_name'>
              Họ và tên
            </label>
            <input
              id='full_name'
              name='full_name'
              required
              maxLength={100}
              value={formValues.full_name}
              onChange={handleFieldChange}
              aria-invalid={Boolean(validationErrors.full_name)}
            />
            {renderFieldError('full_name')}
          </div>
          <div>
            <label className='block mb-2' htmlFor='phone'>
              Số điện thoại
            </label>
            <input
              id='phone'
              name='phone'
              type='tel'
              required
              maxLength={15}
              value={formValues.phone}
              onChange={handleFieldChange}
              aria-invalid={Boolean(validationErrors.phone)}
            />
            {renderFieldError('phone')}
          </div>
          <div>
            <label className='block mb-2' htmlFor='date_of_birth'>
              Ngày sinh
            </label>
            <input
              id='date_of_birth'
              name='date_of_birth'
              type='date'
              value={formValues.date_of_birth}
              onChange={handleFieldChange}
              aria-invalid={Boolean(validationErrors.date_of_birth)}
            />
            {renderFieldError('date_of_birth')}
          </div>
        </div>
      </div>

      <div className='card p-5 sm:p-6'>
        <h3 className='text-base font-medium text-text-primary mb-6 pb-4 border-b border-border'>
          Thông tin công việc
        </h3>
        <div className='grid grid-cols-1 sm:grid-cols-2 gap-5 text-sm text-text-secondary'>
          <div>
            <label className='block mb-2' htmlFor='employee_type'>
              Loại nhân viên
            </label>
            <select
              id='employee_type'
              name='employee_type'
              value={formValues.employee_type}
              onChange={handleFieldChange}
              required
              aria-invalid={Boolean(validationErrors.employee_type)}
            >
              <option value='' disabled>
                Chọn loại nhân viên
              </option>
              <option value='PART_TIME'>Bán thời gian</option>
              <option value='FULL_TIME'>Toàn thời gian</option>
            </select>
            {renderFieldError('employee_type')}
          </div>
          <div>
            <label className='block mb-2' htmlFor='start_date'>
              Ngày bắt đầu
            </label>
            <input
              id='start_date'
              name='start_date'
              type='date'
              required
              value={formValues.start_date}
              onChange={handleFieldChange}
              aria-invalid={Boolean(validationErrors.start_date)}
            />
            {renderFieldError('start_date')}
          </div>
          {isEditMode && (
            <>
              <div>
                <label className='block mb-2' htmlFor='employment_status'>
                  Trạng thái làm việc
                </label>
                <select
                  id='employment_status'
                  name='employment_status'
                  value={formValues.employment_status}
                  onChange={handleFieldChange}
                  aria-invalid={Boolean(validationErrors.employment_status)}
                >
                  <option value=''>Không thay đổi</option>
                  <option value='ACTIVE'>Đang làm việc</option>
                  <option value='ON_LEAVE'>Đang nghỉ phép</option>
                  <option value='RESIGNED'>Đã nghỉ việc</option>
                </select>
                {renderFieldError('employment_status')}
              </div>
              <div>
                <label className='block mb-2' htmlFor='probation_status'>
                  Trạng thái thử việc
                </label>
                <select
                  id='probation_status'
                  name='probation_status'
                  value={formValues.probation_status}
                  onChange={handleFieldChange}
                  aria-invalid={Boolean(validationErrors.probation_status)}
                >
                  <option value=''>Không thay đổi</option>
                  <option value='NOT_STARTED'>Chưa bắt đầu</option>
                  <option value='IN_PROGRESS'>Đang thực hiện</option>
                  <option value='PASSED'>Đạt</option>
                  <option value='FAILED'>Không đạt</option>
                </select>
                {renderFieldError('probation_status')}
              </div>
            </>
          )}
        </div>
      </div>

      <div className='flex flex-col-reverse sm:flex-row justify-end gap-3 pt-2'>
        <button
          type='button'
          className='btn-secondary'
          onClick={() => (onCancel ? onCancel() : navigate(-1))}
        >
          Hủy
        </button>
        <button
          type='submit'
          disabled={loading}
          className='btn-primary flex items-center justify-center'
        >
          {loading && <Loader2Icon className='w-4 h-4 mr-2 animate-spin' />}
          {isEditMode ? 'Cập nhật nhân viên' : 'Tạo nhân viên'}
        </button>
      </div>
    </form>
  )
}

export default EmployeeForm
