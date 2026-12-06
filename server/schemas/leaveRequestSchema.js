import { z } from 'zod'
import {
    dateStringSchema,
    positiveIntegerIdSchema,
} from './commonSchemas.js'

const mysqlDateTimeDateSchema = dateStringSchema.refine(
    (value) => value >= '1000-01-01' && value <= '9999-12-31',
    {
        error: 'Date must be between 1000-01-01 and 9999-12-31.',
    },
)

export const submitLeaveRequestSchema = z
    .object({
        start_date: mysqlDateTimeDateSchema,
        end_date: mysqlDateTimeDateSchema,
        reason: z.string().trim().min(1, 'Reason is required'),
    })
    .strict()
    .refine((value) => value.start_date <= value.end_date, {
        error: 'End date must not be before start date.',
        path: ['end_date'],
    })

export const leaveRequestStatusSchema = z
    .enum(['PENDING', 'APPROVED', 'REJECTED'])
    .optional()

export const leaveRequestListQuerySchema = z
    .object({
        status: leaveRequestStatusSchema,
    })
    .strict()

export const leaveRequestIdSchema = z
    .object({
        request_id: positiveIntegerIdSchema,
    })
    .strict()
