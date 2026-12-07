import { Router } from 'express';
import { validate } from '../middleware/validate';
import { requireAdmin, requireRole } from '../middleware/auth';
import { ApiError } from '../utils/ApiError';
import type { Request, Response, NextFunction } from 'express';
import { createPaymentSchema, paymentIdParamSchema, paymentListQuerySchema, voidPaymentSchema } from '../validators/payment.validator';
import { create, list, detail, voidPaymentTx } from '../controllers/payment.controller';

const router = Router();

// Keep the old admin-only clients from accidentally posting an incomplete
// payment after staff posting was enabled. Staff clients must explicitly state
// today's date; the controller applies the business-day rule afterward.
function requireStaffPaymentDate(req: Request, _res: Response, next: NextFunction): void {
  if (req.admin?.role === 'STAFF' && !req.body?.paymentDate) {
    next(ApiError.forbidden('Staff payment records must include a payment date.', 'FORBIDDEN_ROLE'));
    return;
  }
  next();
}

// Money only ever enters the ledger through admin approval (staff submit a
// payment REQUEST), so both posting and voiding are admin-only.
router.get('/', validate({ query: paymentListQuerySchema }), list);
// Both portals may receive money.  The service resolves the payer and applies
// FIFO allocation; staff cannot void or otherwise mutate an existing payment.
router.post('/', requireRole('ADMIN', 'STAFF'), requireStaffPaymentDate, validate({ body: createPaymentSchema }), create);
router.get('/:id', validate({ params: paymentIdParamSchema }), detail);
router.post('/:id/void', requireAdmin, validate({ params: paymentIdParamSchema, body: voidPaymentSchema }), voidPaymentTx);

export default router;
