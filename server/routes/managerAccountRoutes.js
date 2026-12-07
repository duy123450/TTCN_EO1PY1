import express from 'express'
import {
    authenticateToken,
    authorizeRoles,
} from '../middleware/authMiddleware.js'
import validateRequest from '../middleware/validateRequest.js'
import {
    managerAccountCreateSchema,
    managerAccountIdParamsSchema,
    managerAccountStatusUpdateSchema,
} from '../schemas/managerAccountSchema.js'
import {
    createManagerAccount,
    getManagerAccounts,
    updateManagerAccountStatus,
} from '../controllers/managerAccountController.js'

const router = express.Router()

router.use(authenticateToken, authorizeRoles('ADMIN'))

router.get('/', getManagerAccounts)
router.post(
    '/',
    validateRequest(
        { body: managerAccountCreateSchema },
        { message: 'Invalid manager account data', includeErrors: false },
    ),
    createManagerAccount,
)
router.patch(
    '/:id/account-status',
    validateRequest(
        {
            params: managerAccountIdParamsSchema,
            body: managerAccountStatusUpdateSchema,
        },
        { message: 'Invalid manager account status data', includeErrors: false },
    ),
    updateManagerAccountStatus,
)

export default router
