import express from 'express'
import {
    authenticateToken,
    authorizeRoles,
} from '../middleware/authMiddleware.js'
import validateRequest from '../middleware/validateRequest.js'
import { managerAnalyticsQuerySchema } from '../schemas/managerAnalyticsSchema.js'
import {
    getManagerDashboard,
    getManagerReport,
} from '../controllers/managerAnalyticsController.js'

const router = express.Router()

router.use(authenticateToken, authorizeRoles('MANAGER'))

const validatePeriod = validateRequest(
    { query: managerAnalyticsQuerySchema },
    { message: 'Tháng báo cáo không hợp lệ.', includeErrors: false },
)

router.get('/dashboard', validatePeriod, getManagerDashboard)
router.get('/reports', validatePeriod, getManagerReport)

export default router
