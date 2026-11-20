import { Router } from 'express';
import { validate } from '../middleware/validate';
import {
  createVisitorOrderSchema,
  visitorOrderListQuerySchema,
  visitorOrderIdParamSchema,
} from '../validators/visitorOrder.validator';
import { create, list, detail } from '../controllers/visitorOrder.controller';

const router = Router();

router.get('/', validate({ query: visitorOrderListQuerySchema }), list);
router.post('/', validate({ body: createVisitorOrderSchema }), create);
router.get('/:id', validate({ params: visitorOrderIdParamSchema }), detail);

export default router;
