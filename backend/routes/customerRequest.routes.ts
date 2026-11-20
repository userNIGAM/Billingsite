import { Router } from 'express';
import { validate } from '../middleware/validate';
import { requireAdmin } from '../middleware/auth';
import {
  submitCustomerRequestSchema,
  customerRequestListQuerySchema,
  customerRequestIdParamSchema,
  approveCustomerRequestSchema,
  rejectCustomerRequestSchema,
} from '../validators/customerRequest.validator';
import { submit, list, detail, approve, reject } from '../controllers/customerRequest.controller';

const router = Router();

// Staff propose new customers; only admins approve them into the ledger.
router.get('/', validate({ query: customerRequestListQuerySchema }), list);
router.post('/', validate({ body: submitCustomerRequestSchema }), submit);
router.get('/:id', validate({ params: customerRequestIdParamSchema }), detail);
router.post('/:id/approve', requireAdmin, validate({ params: customerRequestIdParamSchema, body: approveCustomerRequestSchema }), approve);
router.post('/:id/reject', requireAdmin, validate({ params: customerRequestIdParamSchema, body: rejectCustomerRequestSchema }), reject);

export default router;
