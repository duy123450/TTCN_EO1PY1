import express from 'express'
import {
    authenticateToken,
    authorizeRoles,
} from '../middleware/authMiddleware.js'
import validateRequest from '../middleware/validateRequest.js'
import {
    approveOvertimeRequest,
    getApprovedOvertimeRecords,
    getMyOvertimeRequests,
    getOvertimeRequests,
    rejectOvertimeRequest,
    submitOvertimeRequest,
} from '../controllers/overtimeRequestController.js'
import {
    approveOvertimeRequestSchema,
    overtimeRequestIdSchema,
    overtimeRequestListQuerySchema,
    rejectOvertimeRequestSchema,
    submitOvertimeRequestSchema,
} from '../schemas/overtimeRequestSchema.js'

const router = express.Router()

router.use(authenticateToken)

const validateSubmission = validateRequest(
    { body: submitOvertimeRequestSchema },
    { message: 'Invalid overtime request', includeErrors: false },
)
const validateListQuery = validateRequest(
    { query: overtimeRequestListQuerySchema },
    { message: 'Invalid overtime request filters', includeErrors: false },
)
const validateRequestId = validateRequest(
    { params: overtimeRequestIdSchema },
    { message: 'Invalid overtime request ID', includeErrors: false },
)
const validateApproval = validateRequest(
    { params: overtimeRequestIdSchema, body: approveOvertimeRequestSchema },
    { message: 'Invalid overtime approval', includeErrors: false },
)
const validateRejection = validateRequest(
    { params: overtimeRequestIdSchema, body: rejectOvertimeRequestSchema },
    { message: 'Invalid overtime rejection', includeErrors: false },
)

router.post(
    '/',
    authorizeRoles('EMPLOYEE'),
    validateSubmission,
    submitOvertimeRequest,
)
router.get(
    '/me',
    authorizeRoles('EMPLOYEE'),
    validateListQuery,
    getMyOvertimeRequests,
)
router.get(
    '/approved',
    authorizeRoles('EMPLOYEE', 'MANAGER'),
    getApprovedOvertimeRecords,
)
router.get(
    '/',
    authorizeRoles('MANAGER'),
    validateListQuery,
    getOvertimeRequests,
)
router.post(
    '/:request_id/approve',
    authorizeRoles('MANAGER'),
    validateApproval,
    approveOvertimeRequest,
)
router.post(
    '/:request_id/reject',
    authorizeRoles('MANAGER'),
    validateRejection,
    rejectOvertimeRequest,
)

export default router
