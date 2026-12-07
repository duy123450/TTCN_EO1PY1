import express from 'express'
import {
    authenticateToken,
    authorizeRoles,
} from '../middleware/authMiddleware.js'
import validateRequest from '../middleware/validateRequest.js'
import {
    salaryConfigCreateBodySchema,
    salaryConfigIdParamsSchema,
    salaryConfigPeriodBodySchema,
    salaryConfigUpdateBodySchema,
} from '../schemas/salaryConfigSchema.js'
import {
    createSalaryConfig,
    getSalaryConfigs,
    updateSalaryConfig,
    updateSalaryConfigPeriod,
} from '../controllers/salaryConfigController.js'

const router = express.Router()

router.use(authenticateToken, authorizeRoles('MANAGER'))

const validateId = validateRequest(
    { params: salaryConfigIdParamsSchema },
    { message: 'Mã cấu hình lương không hợp lệ.', includeErrors: false },
)
const validateConfig = validateRequest(
    { body: salaryConfigCreateBodySchema },
    { message: 'Thông tin cấu hình lương không hợp lệ.', includeErrors: false },
)
const validateUpdate = validateRequest(
    {
        params: salaryConfigIdParamsSchema,
        body: salaryConfigUpdateBodySchema,
    },
    { message: 'Thông tin cấu hình lương không hợp lệ.', includeErrors: false },
)
const validatePeriod = validateRequest(
    {
        params: salaryConfigIdParamsSchema,
        body: salaryConfigPeriodBodySchema,
    },
    { message: 'Khoảng hiệu lực không hợp lệ.', includeErrors: false },
)

router.get('/', getSalaryConfigs)
router.post('/', validateConfig, createSalaryConfig)
router.put('/:id', validateUpdate, updateSalaryConfig)
router.patch('/:id/effective-period', validatePeriod, updateSalaryConfigPeriod)

export default router
