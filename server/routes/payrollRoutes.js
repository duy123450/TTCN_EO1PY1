import express from 'express'
import {
    authenticateToken,
    authorizeRoles,
} from '../middleware/authMiddleware.js'
import validateRequest from '../middleware/validateRequest.js'
import {
    payrollAdjustmentsBodySchema,
    payrollDraftBodySchema,
    payrollFinalizeBodySchema,
    payrollFinalizeParamsSchema,
    payrollIdParamsSchema,
    payrollListQuerySchema,
} from '../schemas/payrollSchema.js'
import {
    createPayrollDrafts,
    finalizePayrollMonth,
    getPayrolls,
    updatePayrollAdjustments,
} from '../controllers/payrollController.js'

const router = express.Router()

router.use(authenticateToken, authorizeRoles('MANAGER'))

const validateList = validateRequest(
    { query: payrollListQuerySchema },
    { message: 'Tháng lương không hợp lệ.', includeErrors: false },
)
const validateDraft = validateRequest(
    { body: payrollDraftBodySchema },
    { message: 'Tháng lương không hợp lệ.', includeErrors: false },
)
const validateAdjustments = validateRequest(
    {
        params: payrollIdParamsSchema,
        body: payrollAdjustmentsBodySchema,
    },
    { message: 'Thông tin điều chỉnh lương không hợp lệ.', includeErrors: false },
)
const validateFinalize = validateRequest(
    {
        params: payrollFinalizeParamsSchema,
        body: payrollFinalizeBodySchema,
    },
    { message: 'Yêu cầu chốt lương không hợp lệ.', includeErrors: false },
)

router.get('/', validateList, getPayrolls)
router.post('/drafts', validateDraft, createPayrollDrafts)
router.put('/:id/adjustments', validateAdjustments, updatePayrollAdjustments)
router.post('/:month/finalize', validateFinalize, finalizePayrollMonth)

export default router
