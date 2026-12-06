import { z } from 'zod'
import { parseVietnamLocalDateTime } from '../utils/overtimeTime.js'
import { positiveIntegerIdSchema } from './commonSchemas.js'

const vietnamLocalDateTimeSchema = z
    .string()
    .regex(
        /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/,
        'Use a Vietnam-local date and time.',
    )
    .refine((value) => parseVietnamLocalDateTime(value) !== null, {
        error: 'Enter a valid Vietnam-local date and time within the supported range.',
    })

export const submitOvertimeRequestSchema = z
    .object({
        start_time: vietnamLocalDateTimeSchema,
        end_time: vietnamLocalDateTimeSchema,
        reason: z.string().trim().min(1, 'Reason is required').max(2000),
    })
    .strict()
    .refine(
        ({ start_time: startTime, end_time: endTime }) => {
            const start = parseVietnamLocalDateTime(startTime)
            const end = parseVietnamLocalDateTime(endTime)
            return start !== null && end !== null && end > start
        },
        { error: 'End time must be later than start time.' },
    )

export const overtimeRequestListQuerySchema = z
    .object({
        status: z.enum(['PENDING', 'APPROVED', 'REJECTED']).optional(),
    })
    .strict()

export const overtimeRequestIdSchema = z
    .object({
        request_id: positiveIntegerIdSchema,
    })
    .strict()

export const approveOvertimeRequestSchema = z
    .object({
        confirmed_minutes: z.number().int().positive(),
    })
    .strict()

export const rejectOvertimeRequestSchema = z.object({}).strict()
