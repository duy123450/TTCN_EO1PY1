import express from 'express'
import {
    authenticateToken,
    authorizeRoles,
} from '../middleware/authMiddleware.js'
import validateRequest from '../middleware/validateRequest.js'
import {
    confirmShiftExchange,
    createShiftExchange,
    listShiftExchanges,
    volunteerForShiftExchange,
} from '../controllers/shiftExchangeController.js'
import {
    confirmShiftExchangeBodySchema,
    createShiftExchangeBodySchema,
    shiftExchangeIdParamsSchema,
    shiftExchangeListQuerySchema,
    volunteerShiftExchangeBodySchema,
} from '../schemas/shiftExchangeSchema.js'

const router = express.Router()

router.use(authenticateToken, authorizeRoles('EMPLOYEE'))

router.get(
    '/',
    validateRequest(
        { query: shiftExchangeListQuerySchema },
        { message: 'Chọn một khoảng tuần hợp lệ.', includeErrors: false },
    ),
    listShiftExchanges,
)
router.post(
    '/',
    validateRequest(
        { body: createShiftExchangeBodySchema },
        { message: 'Thông tin yêu cầu đổi ca không hợp lệ.', includeErrors: false },
    ),
    createShiftExchange,
)
router.post(
    '/:switch_id/volunteer',
    validateRequest(
        {
            params: shiftExchangeIdParamsSchema,
            body: volunteerShiftExchangeBodySchema,
        },
        { message: 'Thông tin nhận thay ca không hợp lệ.', includeErrors: false },
    ),
    volunteerForShiftExchange,
)
router.post(
    '/:switch_id/confirm',
    validateRequest(
        {
            params: shiftExchangeIdParamsSchema,
            body: confirmShiftExchangeBodySchema,
        },
        { message: 'Thông tin xác nhận đổi ca không hợp lệ.', includeErrors: false },
    ),
    confirmShiftExchange,
)

export default router
