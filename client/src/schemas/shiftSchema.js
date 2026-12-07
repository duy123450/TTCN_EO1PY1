import { z } from 'zod'
import {
  dateStringSchema,
  positiveIntegerIdSchema,
  timeStringSchema,
} from './commonSchemas'

const minutesOf = (value) => {
  const parsed = timeStringSchema.safeParse(value)
  if (!parsed.success) {
    return null
  }

  const [hours, minutes] = value.split(':').map(Number)
  return hours * 60 + minutes
}

export const createShiftEditorSchema = ({
  employees,
  weekStart,
  weekEnd,
  existingShifts,
  excludedShiftId,
}) =>
  z
    .object({
      employee_id: z
        .string()
        .refine(
          (value) =>
            positiveIntegerIdSchema.safeParse(value).success &&
            employees.some(
              (employee) => String(employee.employee_id) === value,
            ),
          { error: 'Vui lòng chọn nhân viên cho ca làm này.' },
        )
        .transform((value) => positiveIntegerIdSchema.parse(value)),
      work_date: z.string().refine(
        (value) => dateStringSchema.safeParse(value).success,
        { error: 'Vui lòng nhập ngày làm việc hợp lệ.' },
      ),
      start_time: z.string().refine(
        (value) => timeStringSchema.safeParse(value).success,
        { error: 'Vui lòng nhập giờ bắt đầu và giờ kết thúc hợp lệ.' },
      ),
      end_time: z.string().refine(
        (value) => timeStringSchema.safeParse(value).success,
        { error: 'Vui lòng nhập giờ bắt đầu và giờ kết thúc hợp lệ.' },
      ),
    })
    .strict()
    .superRefine((shift, context) => {
      if (
        dateStringSchema.safeParse(shift.work_date).success &&
        (shift.work_date < weekStart || shift.work_date > weekEnd)
      ) {
        context.addIssue({
          code: 'custom',
          path: ['work_date'],
          message: 'Ngày làm việc phải nằm trong tuần đã chọn.',
        })
      }

      const startMinutes = minutesOf(shift.start_time)
      const endMinutes = minutesOf(shift.end_time)
      if (startMinutes === null || endMinutes === null) {
        return
      }
      if (endMinutes <= startMinutes) {
        context.addIssue({
          code: 'custom',
          path: ['end_time'],
          message:
            'Giờ kết thúc phải sau giờ bắt đầu. Ca làm qua đêm không được hỗ trợ.',
        })
        return
      }

      const overlaps = existingShifts.some((existingShift) => {
        if (
          existingShift.shift_id === excludedShiftId ||
          existingShift.employee_id !== shift.employee_id ||
          existingShift.work_date !== shift.work_date
        ) {
          return false
        }

        const existingStart = minutesOf(
          typeof existingShift.start_time === 'string'
            ? existingShift.start_time.slice(0, 5)
            : '',
        )
        const existingEnd = minutesOf(
          typeof existingShift.end_time === 'string'
            ? existingShift.end_time.slice(0, 5)
            : '',
        )
        return (
          existingStart !== null &&
          existingEnd !== null &&
          startMinutes < existingEnd &&
          endMinutes > existingStart
        )
      })

      if (overlaps) {
        context.addIssue({
          code: 'custom',
          path: ['shift'],
          message:
            'Ca làm này bị trùng với một ca khác đã phân cho nhân viên trong ngày.',
        })
      }
    })
