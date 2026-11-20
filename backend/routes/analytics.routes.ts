import { Router } from 'express';
import { validate } from '../middleware/validate';
import {
  analyticsQuerySchema,
  monthlySummaryQuerySchema,
  generateMonthlySummarySchema,
} from '../validators/analytics.validator';
import { overview, monthly, generateMonth } from '../controllers/analytics.controller';

const router = Router();

router.get('/overview', validate({ query: analyticsQuerySchema }), overview);
router.get('/monthly', validate({ query: monthlySummaryQuerySchema }), monthly);
router.post('/monthly/generate', validate({ body: generateMonthlySummarySchema }), generateMonth);

export default router;
