import express from 'express'
import {
    authenticateToken,
    authorizeRoles,
} from '../middleware/authMiddleware.js'
import validateRequest from '../middleware/validateRequest.js'
import {
    attendanceCheckInBodySchema,
    attendanceCheckOutBodySchema,
    employeeAttendanceQuerySchema,
    managerAttendanceQuerySchema,
    submitAttendanceCorrectionSchema,
    correctionListQuerySchema,
    correctionIdSchema,
    rejectAttendanceCorrectionSchema,
} from '../schemas/attendanceSchema.js'
import {
    checkIn,
    checkOut,
    getAttendance,
    submitCorrection,
    getMyCorrections,
    getCorrectionRequests,
    getCorrectionDetail,
    approveCorrection,
    rejectCorrection,
    getCorrectionAudit,
} from '../controllers/attendanceController.js'
import { getAttendanceHoursSummary } from '../controllers/attendanceHoursController.js'
import { attendanceHoursQuerySchema } from '../schemas/attendanceHoursSchema.js'

const router = express.Router()

router.use(authenticateToken)

const validateCheckIn = validateRequest(
    { body: attendanceCheckInBodySchema },
    { message: 'Invalid attendance check-in data', includeErrors: false },
)

const validateCheckOut = validateRequest(
    { body: attendanceCheckOutBodySchema },
    { message: 'Check-out does not accept request fields', includeErrors: false },
)

const validateManagerAttendanceQuery = validateRequest(
    { query: managerAttendanceQuerySchema },
    { message: 'Invalid attendance filters', includeErrors: false },
)

const validateAttendanceHoursQuery = validateRequest(
    { query: attendanceHoursQuerySchema },
    { message: 'Invalid attendance hours period', includeErrors: false },
)

const validateEmployeeAttendanceQuery = validateRequest(
    { query: employeeAttendanceQuerySchema },
    { message: 'Invalid attendance filters', includeErrors: false },
)

const validateAttendanceQuery = (req, res, next) => {
    const validate =
        req.user.role === 'MANAGER'
            ? validateManagerAttendanceQuery
            : validateEmployeeAttendanceQuery
    return validate(req, res, next)
}

const validateSubmitCorrection = validateRequest(
    { body: submitAttendanceCorrectionSchema },
    { message: 'Invalid attendance correction request', includeErrors: false },
)

const validateCorrectionList = validateRequest(
    { query: correctionListQuerySchema },
    { message: 'Invalid correction request filters', includeErrors: false },
)

const validateCorrectionId = validateRequest(
    { params: correctionIdSchema },
    { message: 'Invalid correction request ID', includeErrors: false },
)

const validateRejectCorrection = validateRequest(
    { body: rejectAttendanceCorrectionSchema },
    { message: 'Invalid rejection reason', includeErrors: false },
)

router.post(
    '/check-in',
    authorizeRoles('EMPLOYEE'),
    validateCheckIn,
    checkIn,
)
router.post(
    '/check-out',
    authorizeRoles('EMPLOYEE'),
    validateCheckOut,
    checkOut,
)
router.get(
    '/',
    authorizeRoles('MANAGER', 'EMPLOYEE'),
    validateAttendanceQuery,
    getAttendance,
)
router.get(
    '/hours-summary',
    authorizeRoles('MANAGER'),
    validateAttendanceHoursQuery,
    getAttendanceHoursSummary,
)

router.post(
    '/corrections',
    authorizeRoles('EMPLOYEE'),
    validateSubmitCorrection,
    submitCorrection,
)
router.get(
    '/corrections/me',
    authorizeRoles('EMPLOYEE'),
    validateCorrectionList,
    getMyCorrections,
)
router.get(
    '/corrections',
    authorizeRoles('MANAGER'),
    validateCorrectionList,
    getCorrectionRequests,
)
router.get(
    '/corrections/audit',
    authorizeRoles('MANAGER'),
    getCorrectionAudit,
)
router.get(
    '/corrections/:correction_id',
    authorizeRoles('MANAGER', 'EMPLOYEE'),
    validateCorrectionId,
    getCorrectionDetail,
)
router.post(
    '/corrections/:correction_id/approve',
    authorizeRoles('MANAGER'),
    validateCorrectionId,
    approveCorrection,
)
router.post(
    '/corrections/:correction_id/reject',
    authorizeRoles('MANAGER'),
    validateCorrectionId,
    validateRejectCorrection,
    rejectCorrection,
)

export default router
