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
    personalPayslipQuerySchema,
} from '../schemas/payrollSchema.js'
import {
    createPayrollDrafts,
    finalizePayrollMonth,
    getPayrollHistory,
    getPersonalPayslips,
    getPayrolls,
    updatePayrollAdjustments,
} from '../controllers/payrollController.js'

const router = express.Router()

router.use(authenticateToken)

const validateList = validateRequest(
    { query: payrollListQuerySchema },
    { message: 'Tháng lương không hợp lệ.', includeErrors: false },
)
const validatePersonalPayslip = validateRequest(
    { query: personalPayslipQuerySchema },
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

router.get(
    '/me',
    authorizeRoles('EMPLOYEE'),
    validatePersonalPayslip,
    getPersonalPayslips,
)

router.use(authorizeRoles('MANAGER'))

router.get('/', validateList, getPayrolls)
router.get(
    '/:id/history',
    validateRequest(
        { params: payrollIdParamsSchema },
        { message: 'Mã bảng lương không hợp lệ.', includeErrors: false },
    ),
    getPayrollHistory,
)
router.post('/drafts', validateDraft, createPayrollDrafts)
router.put('/:id/adjustments', validateAdjustments, updatePayrollAdjustments)
router.post('/:month/finalize', validateFinalize, finalizePayrollMonth)

export default router
