import { Router } from 'express';
import { validate } from '../middleware/validate';
import { requireAdmin } from '../middleware/auth';
import { createPaymentSchema, paymentIdParamSchema, paymentListQuerySchema, voidPaymentSchema } from '../validators/payment.validator';
import { create, list, detail, voidPaymentTx } from '../controllers/payment.controller';

const router = Router();

// Money only ever enters the ledger through admin approval (staff submit a
// payment REQUEST), so both posting and voiding are admin-only.
router.get('/', validate({ query: paymentListQuerySchema }), list);
router.post('/', requireAdmin, validate({ body: createPaymentSchema }), create);
router.get('/:id', validate({ params: paymentIdParamSchema }), detail);
router.post('/:id/void', requireAdmin, validate({ params: paymentIdParamSchema, body: voidPaymentSchema }), voidPaymentTx);

export default router;