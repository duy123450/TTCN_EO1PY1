import { z } from 'zod'
import {
    dateStringSchema,
    positiveIntegerIdSchema,
    timeStringSchema,
} from './commonSchemas.js'

const timeWithOptionalSecondsSchema = z.union([
    timeStringSchema.transform((value) => `${value}:00`),
    z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$/, {
        error: 'Nhập giờ hợp lệ theo định dạng HH:mm.',
    }),
])

const hasOrderedTimes = ({ start_time: startTime, end_time: endTime }) =>
    endTime > startTime

export const shiftExchangeIdParamsSchema = z.object({
    switch_id: positiveIntegerIdSchema,
})

export const shiftExchangeListQuerySchema = z
    .object({
        week_start: dateStringSchema,
        week_end: dateStringSchema,
    })
    .strict()
    .refine(({ week_start: start, week_end: end }) => start <= end, {
        error: 'Khoảng tuần không hợp lệ.',
    })

export const createShiftExchangeBodySchema = z
    .object({
        shift_id: positiveIntegerIdSchema,
        start_time: timeWithOptionalSecondsSchema,
        end_time: timeWithOptionalSecondsSchema,
    })
    .strict()
    .refine(hasOrderedTimes, {
        error: 'Thời gian kết thúc phải sau thời gian bắt đầu.',
    })

export const volunteerShiftExchangeBodySchema = z
    .object({
        start_time: timeWithOptionalSecondsSchema,
        end_time: timeWithOptionalSecondsSchema,
    })
    .strict()
    .refine(hasOrderedTimes, {
        error: 'Thời gian kết thúc phải sau thời gian bắt đầu.',
    })

export const confirmShiftExchangeBodySchema = z
    .object({
        decision: z.enum(['CONFIRM', 'DECLINE'], {
            error: 'Chọn xác nhận hoặc từ chối yêu cầu đổi ca.',
        }),
    })
    .strict()
