import { Router } from 'express';
import { validate } from '../middleware/validate';
import {
  createKitchenUserSchema,
  updateKitchenUserSchema,
  kitchenUserListQuerySchema,
  kitchenUserIdParamSchema,
  resetKitchenPasswordSchema,
  kitchenUserStatusSchema,
} from '../validators/kitchenUser.validator';
import { create, list, detail, update, changeStatus, resetPassword } from '../controllers/kitchenUser.controller';

/**
 * Kitchen display LOGIN accounts. Admin-managed only.
 * Separate from /staff-users (canteen staff portal accounts).
 */
const router = Router();

router.get('/', validate({ query: kitchenUserListQuerySchema }), list);
router.post('/', validate({ body: createKitchenUserSchema }), create);
router.get('/:id', validate({ params: kitchenUserIdParamSchema }), detail);
router.patch('/:id', validate({ params: kitchenUserIdParamSchema, body: updateKitchenUserSchema }), update);
router.patch('/:id/status', validate({ params: kitchenUserIdParamSchema, body: kitchenUserStatusSchema }), changeStatus);
router.post('/:id/reset-password', validate({ params: kitchenUserIdParamSchema, body: resetKitchenPasswordSchema }), resetPassword);

export default router;
