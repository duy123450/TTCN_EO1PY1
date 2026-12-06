import { z } from 'zod'

const requiredNonWhitespaceString = (maxLength) =>
    z.string().refine((value) => {
        const trimmedValue = value.trim()
        return trimmedValue.length > 0 && trimmedValue.length <= maxLength
    })

export const managerAccountCreateSchema = z.object({
    username: requiredNonWhitespaceString(50),
    password: z.string().min(1),
}).strict()

export const managerAccountIdParamsSchema = z.object({
    id: z.union([z.number(), z.string()])
        .transform((value) => {
            if (typeof value !== 'string') return value
            return /^\\d+$/.test(value) ? Number(value) : Number.NaN
        })
        .refine((value) => Number.isSafeInteger(value) && value > 0),
})

export const managerAccountStatusSchema = z.object({
    account_status: z.enum(['ACTIVE', 'INACTIVE', 'LOCKED']),
}).strict()
