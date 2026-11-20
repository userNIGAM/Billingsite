import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../middleware/validate';
import { objectId } from '../validators/common';
import { search, outstanding } from '../controllers/customer.controller';

const customerSearchQuerySchema = z.object({
  q: z.string().trim().max(100).default(''),
  includeOffline: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
});

const outstandingQuerySchema = z.object({
  consumerType: z.enum(['INDIVIDUAL', 'BOSS', 'STAFF', 'OFFICE']),
  consumerId: objectId,
});

const router = Router();

router.get('/search', validate({ query: customerSearchQuerySchema }), search);
router.get('/outstanding', validate({ query: outstandingQuerySchema }), outstanding);

export default router;
