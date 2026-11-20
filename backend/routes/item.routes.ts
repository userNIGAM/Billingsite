import { Router } from 'express';
import { validate } from '../middleware/validate';
import { requireAdmin } from '../middleware/auth';
import { itemIdParamSchema, itemListQuerySchema, createItemSchema, updateItemSchema } from '../validators/item.validator';
import { create, list, detail, update, deactivate } from '../controllers/item.controller';

const router = Router();

// Staff read the menu to build an order; only admins may change it.
router.get('/', validate({ query: itemListQuerySchema }), list);
router.post('/', requireAdmin, validate({ body: createItemSchema }), create);
router.get('/:id', validate({ params: itemIdParamSchema }), detail);
router.patch('/:id', requireAdmin, validate({ params: itemIdParamSchema, body: updateItemSchema }), update);
router.post('/:id/deactivate', requireAdmin, validate({ params: itemIdParamSchema }), deactivate);
// Soft delete, preserving history (PLAN §10).
router.delete('/:id', requireAdmin, validate({ params: itemIdParamSchema }), deactivate);

export default router;