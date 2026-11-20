import { Router } from 'express';
import { validate } from '../middleware/validate';
import { requireAdmin } from '../middleware/auth';
import {
  submitPaymentRequestSchema,
  paymentRequestListQuerySchema,
  paymentRequestIdParamSchema,
  editPaymentRequestSchema,
  approvePaymentRequestSchema,
  rejectPaymentRequestSchema,
} from '../validators/paymentRequest.validator';
import { submit, list, detail, edit, approve, reject, cancel } from '../controllers/paymentRequest.controller';

const router = Router();

// Both roles submit and watch their own; only admins verify.
router.get('/', validate({ query: paymentRequestListQuerySchema }), list);
router.post('/', validate({ body: submitPaymentRequestSchema }), submit);
router.get('/:id', validate({ params: paymentRequestIdParamSchema }), detail);
router.patch('/:id', requireAdmin, validate({ params: paymentRequestIdParamSchema, body: editPaymentRequestSchema }), edit);
router.post('/:id/approve', requireAdmin, validate({ params: paymentRequestIdParamSchema, body: approvePaymentRequestSchema }), approve);
router.post('/:id/reject', requireAdmin, validate({ params: paymentRequestIdParamSchema, body: rejectPaymentRequestSchema }), reject);
router.post('/:id/cancel', validate({ params: paymentRequestIdParamSchema }), cancel);

export default router;
