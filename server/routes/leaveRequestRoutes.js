import express from 'express'
import {
    authenticateToken,
    authorizeRoles,
} from '../middleware/authMiddleware.js'
import validateRequest from '../middleware/validateRequest.js'
import {
    getLeaveRequests,
    getMyLeaveRequests,
    approveLeaveRequest,
    rejectLeaveRequest,
    submitLeaveRequest,
} from '../controllers/leaveRequestController.js'
import {
    leaveRequestIdSchema,
    leaveRequestListQuerySchema,
    submitLeaveRequestSchema,
} from '../schemas/leaveRequestSchema.js'

const router = express.Router()

router.use(authenticateToken)

const validateSubmission = validateRequest(
    { body: submitLeaveRequestSchema },
    { message: 'Invalid leave request', includeErrors: false },
)
const validateListQuery = validateRequest(
    { query: leaveRequestListQuerySchema },
    { message: 'Invalid leave request filters', includeErrors: false },
)
const validateRequestId = validateRequest(
    { params: leaveRequestIdSchema },
    { message: 'Invalid leave request ID', includeErrors: false },
)

router.post(
    '/',
    authorizeRoles('EMPLOYEE'),
    validateSubmission,
    submitLeaveRequest,
)
router.get(
    '/me',
    authorizeRoles('EMPLOYEE'),
    validateListQuery,
    getMyLeaveRequests,
)
router.get(
    '/',
    authorizeRoles('MANAGER'),
    validateListQuery,
    getLeaveRequests,
)
router.post(
    '/:request_id/approve',
    authorizeRoles('MANAGER'),
    validateRequestId,
    approveLeaveRequest,
)
router.post(
    '/:request_id/reject',
    authorizeRoles('MANAGER'),
    validateRequestId,
    rejectLeaveRequest,
)

export default router
