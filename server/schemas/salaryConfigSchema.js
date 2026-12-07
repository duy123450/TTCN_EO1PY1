import { z } from 'zod'
import {
    dateStringSchema,
    positiveIntegerIdSchema,
} from './commonSchemas.js'

const employeeTypeSchema = z.enum(['PART_TIME', 'FULL_TIME'])
const hourlyRateSchema = z
    .number()
    .finite()
    .min(0)
    .max(99999999.99)
    .refine((value) => Number(value.toFixed(2)) === value, {
        error: 'Rates may have at most two decimal places',
    })

const salaryConfigFields = {
    employee_type: employeeTypeSchema,
    hourly_rate: hourlyRateSchema,
    probation_hourly_rate: hourlyRateSchema,
    effective_from: dateStringSchema,
    effective_to: dateStringSchema.nullable(),
}

const hasOrderedPeriod = ({ effective_from: from, effective_to: to }) =>
    to === null || from <= to

export const salaryConfigIdParamsSchema = z.object({
    id: positiveIntegerIdSchema,
})

export const salaryConfigCreateBodySchema = z
    .object(salaryConfigFields)
    .strict()
    .refine(hasOrderedPeriod, {
        error: 'effective_to must be on or after effective_from',
        path: ['effective_to'],
    })

export const salaryConfigUpdateBodySchema = salaryConfigCreateBodySchema

export const salaryConfigPeriodBodySchema = z
    .object({
        effective_to: dateStringSchema.nullable(),
    })
    .strict()
