import { z } from 'zod'
import {
    dateStringSchema,
    positiveIntegerIdSchema,
} from './commonSchemas.js'

const dateRangeShape = {
    start_date: dateStringSchema.optional(),
    end_date: dateStringSchema.optional(),
}

const hasOrderedDateRange = ({ start_date: startDate, end_date: endDate }) =>
    startDate === undefined || endDate === undefined || startDate <= endDate

const dateRangeError = 'Start date must not be after end date'

export const attendanceCheckInBodySchema = z
    .object({
        shift_id: positiveIntegerIdSchema,
    })
    .strict()

export const attendanceCheckOutBodySchema = z.object({}).strict()

export const managerAttendanceQuerySchema = z
    .object({
        ...dateRangeShape,
        employee_id: positiveIntegerIdSchema.optional(),
    })
    .strict()
    .refine(hasOrderedDateRange, { error: dateRangeError })

export const employeeAttendanceQuerySchema = z
    .object({
        ...dateRangeShape,
        employee_id: z.unknown().optional(),
    })
    .strict()
    .refine(hasOrderedDateRange, { error: dateRangeError })

const utcTimestampSchema = z
    .string()
    .refine((value) => {
        if (!Number.isFinite(Date.parse(value))) return false
        return /(?:Z|[+-]\d{2}:\d{2})$/.test(value)
    }, {
        error: 'Use an ISO timestamp with a timezone.',
    })

export const submitAttendanceCorrectionSchema = z
    .object({
        attendance_id: positiveIntegerIdSchema,
        check_in: utcTimestampSchema.optional(),
        check_out: utcTimestampSchema.optional(),
        reason: z.string().trim().min(1, 'Reason is required').max(2000),
    })
    .strict()
    .refine(
        (value) => value.check_in !== undefined || value.check_out !== undefined,
        { error: 'At least one proposed timestamp is required.' },
    )

export const correctionStatusSchema = z
    .enum(['PENDING', 'APPROVED', 'REJECTED'])
    .optional()

export const correctionListQuerySchema = z
    .object({
        status: correctionStatusSchema,
    })
    .strict()

export const correctionIdSchema = z
    .object({
        correction_id: positiveIntegerIdSchema,
    })
    .strict()

export const rejectAttendanceCorrectionSchema = z
    .object({
        reason: z.string().trim().min(1, 'Rejection reason is required').max(2000),
    })
    .strict()
