import { z } from 'zod'
import { positiveIntegerIdSchema } from './commonSchemas.js'

const isValidMonth = (value) => {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) return false
    const year = Number(value.slice(0, 4))
    return year >= 1000 && year <= 9998
}

export const payrollMonthSchema = z
    .string()
    .refine(isValidMonth, { error: 'Use a valid YYYY-MM payroll month.' })

export const payrollListQuerySchema = z
    .object({ month: payrollMonthSchema })
    .strict()

export const personalPayslipQuerySchema = z
    .object({ month: payrollMonthSchema.optional() })
    .strict()

export const payrollIdParamsSchema = z.object({
    id: positiveIntegerIdSchema,
})

const adjustmentSchema = z
    .object({
        item_name: z.string().trim().min(1).max(100),
        item_type: z.enum(['INCOME', 'DEDUCTION']),
        amount: z
            .number()
            .finite()
            .min(0)
            .max(9999999999.99)
            .refine((value) => Number(value.toFixed(2)) === value, {
                error: 'Amounts may have at most two decimal places.',
            }),
        description: z.string().trim().min(1).max(2000),
    })
    .strict()

export const payrollAdjustmentsBodySchema = z
    .object({
        adjustments: z.array(adjustmentSchema).max(50),
    })
    .strict()

export const payrollDraftBodySchema = z
    .object({ month: payrollMonthSchema })
    .strict()

export const payrollFinalizeParamsSchema = z.object({
    month: payrollMonthSchema,
})

export const payrollFinalizeBodySchema = z
    .object({ acknowledge_warnings: z.boolean() })
    .strict()
