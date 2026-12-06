import express from 'express'
import {
    authenticateToken,
    authorizeRoles,
} from '../middleware/authMiddleware.js'
import validateRequest from '../middleware/validateRequest.js'
import {
    managerAccountCreateSchema,
    managerAccountIdParamsSchema,
    managerAccountStatusSchema,
} from '../schemas/managerAccountSchema.js'
import {
    getManagerAccounts,
    createManagerAccount,
    updateManagerAccountStatus,
} from '../controllers/managerAccountController.js'

const router = express.Router()

router.use(authenticateToken, authorizeRoles('ADMIN'))

router.get('/', getManagerAccounts)
router.post(
    '/',
    validateRequest(
        { body: managerAccountCreateSchema },
        { message: 'Provide a valid username and password', includeErrors: false },
    ),
    createManagerAccount,
)
router.patch(
    '/:id/status',
    validateRequest(
        { params: managerAccountIdParamsSchema, body: managerAccountStatusSchema },
        { message: 'Provide a valid manager ID and account status', includeErrors: false },
    ),
    updateManagerAccountStatus,
)

export default router
