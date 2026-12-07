import { z } from 'zod'
import {
  dateStringSchema,
} from './commonSchemas'

const requiredText = (fieldName, maxLength) =>
  z
    .string()
    .trim()
    .min(1, { error: `Vui lòng nhập ${fieldName.toLowerCase()}.` })
    .max(maxLength, { error: `${fieldName} không được vượt quá ${maxLength} ký tự.` })

const optionalDateSchema = z
  .union([z.string(), z.null()])
  .refine(
    (value) => value === null || dateStringSchema.safeParse(value).success,
    { error: 'Ngày sinh không hợp lệ.' },
  )

const requiredDateSchema = z
  .string()
  .min(1, { error: 'Vui lòng nhập ngày bắt đầu.' })
  .refine((value) => dateStringSchema.safeParse(value).success, {
    error: 'Ngày bắt đầu không hợp lệ.',
  })

const employeeTypeSchema = z.enum(['PART_TIME', 'FULL_TIME'], {
  error: 'Loại nhân viên không hợp lệ.',
})
const employmentStatusSchema = z.enum(
  ['ACTIVE', 'ON_LEAVE', 'RESIGNED'],
  { error: 'Trạng thái làm việc không hợp lệ.' },
)
const probationStatusSchema = z.enum(
  ['NOT_STARTED', 'IN_PROGRESS', 'PASSED', 'FAILED'],
  { error: 'Trạng thái thử việc không hợp lệ.' },
)

const employeeFields = {
  full_name: requiredText('họ và tên', 100),
  phone: requiredText('số điện thoại', 15),
  date_of_birth: optionalDateSchema,
  employee_type: employeeTypeSchema,
  start_date: requiredDateSchema,
}

const editableFields = {
  ...employeeFields,
  employment_status: employmentStatusSchema,
  probation_status: probationStatusSchema,
}

export const employeeCreateSchema = z
  .object({
    username: requiredText('tên đăng nhập', 50),
    password: z.string().min(1, { error: 'Vui lòng nhập mật khẩu.' }),
    ...employeeFields,
  })
  .strict()

export const employeeUpdateSchema = z
  .object(editableFields)
  .strict()
  .partial()
  .refine((employee) => Object.keys(employee).length > 0, {
    error: 'Vui lòng cung cấp ít nhất một thông tin nhân viên cần cập nhật.',
  })
