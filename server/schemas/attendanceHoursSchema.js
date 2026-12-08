import { z } from 'zod'
import { dateStringSchema } from './commonSchemas.js'

export const attendanceHoursQuerySchema = z
    .object({
        start_date: dateStringSchema,
        end_date: dateStringSchema,
        aggregate: z.enum(['true']).optional(),
    })
    .strict()
    .refine(({ start_date: startDate, end_date: endDate }) => startDate <= endDate, {
        error: 'Start date must not be after end date',
    })
