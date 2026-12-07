import { z } from 'zod'
import { positiveIntegerIdSchema } from './commonSchemas.js'

const requiredNonWhitespaceString = (maxLength) =>
    z.string().refine((value) => {
        const trimmedValue = value.trim()
        return trimmedValue.length > 0 && trimmedValue.length <= maxLength
    })

export const managerAccountIdParamsSchema = z.object({
    id: positiveIntegerIdSchema,
})

export const managerAccountCreateSchema = z.object({
    username: requiredNonWhitespaceString(50),
    password: z.string().min(1),
}).strict()

export const managerAccountStatusUpdateSchema = z.object({
    account_status: z.enum(['ACTIVE', 'INACTIVE', 'LOCKED']),
}).strict()
