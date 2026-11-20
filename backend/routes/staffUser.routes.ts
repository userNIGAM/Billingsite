import { Router } from 'express';
import { validate } from '../middleware/validate';
import {
  createStaffUserSchema,
  updateStaffUserSchema,
  staffUserListQuerySchema,
  staffUserIdParamSchema,
  resetStaffPasswordSchema,
  staffUserStatusSchema,
} from '../validators/staffUser.validator';
import { create, list, detail, update, changeStatus, resetPassword } from '../controllers/staffUser.controller';

/**
 * Staff LOGIN accounts (canteen workers using the staff portal). Deliberately
 * separate from `/staff`, which is the billing-ledger staff of an office
 * khata — same words, completely different things.
 */
const router = Router();

router.get('/', validate({ query: staffUserListQuerySchema }), list);
router.post('/', validate({ body: createStaffUserSchema }), create);
// Declared before `/:id` so the literal segment is never captured as an id.
router.get('/:id', validate({ params: staffUserIdParamSchema }), detail);
router.patch('/:id', validate({ params: staffUserIdParamSchema, body: updateStaffUserSchema }), update);
router.patch('/:id/status', validate({ params: staffUserIdParamSchema, body: staffUserStatusSchema }), changeStatus);
router.post('/:id/reset-password', validate({ params: staffUserIdParamSchema, body: resetStaffPasswordSchema }), resetPassword);

export default router;
