import { Router } from 'express';
import { validate } from '../middleware/validate';
import { requireAdmin } from '../middleware/auth';
import { generateBillSchema, billIdParamSchema, billListQuerySchema, voidBillSchema } from '../validators/bill.validator';
import { generate, list, detail, print, voidBillTx } from '../controllers/bill.controller';

const router = Router();

// Staff may read bills (to show a customer what is owed); only admin money
// can be issued or voided.
router.get('/', validate({ query: billListQuerySchema }), list);
router.post('/generate', requireAdmin, validate({ body: generateBillSchema }), generate);
router.get('/:id', validate({ params: billIdParamSchema }), detail);
router.get('/:id/print', validate({ params: billIdParamSchema }), print);
router.post('/:id/void', requireAdmin, validate({ params: billIdParamSchema, body: voidBillSchema }), voidBillTx);

export default router;