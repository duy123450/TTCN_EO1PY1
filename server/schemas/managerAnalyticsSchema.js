import { z } from 'zod'
import { payrollMonthSchema } from './payrollSchema.js'

export const managerAnalyticsQuerySchema = z
    .object({ month: payrollMonthSchema })
    .strict()
