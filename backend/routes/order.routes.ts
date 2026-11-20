import { Router } from 'express';
import { validate } from '../middleware/validate';
import { createOrderSchema, orderIdParamSchema, orderListQuerySchema } from '../validators/order.validator';
import { create, list, detail, summary } from '../controllers/order.controller';

const router = Router();

router.get('/', validate({ query: orderListQuerySchema }), list);
// Declared before `/:id` so the literal segment is never captured as an id.
router.get('/summary', summary);
router.post('/', validate({ body: createOrderSchema }), create);
router.get('/:id', validate({ params: orderIdParamSchema }), detail);

export default router;
