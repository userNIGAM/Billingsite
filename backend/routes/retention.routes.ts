import { Router } from 'express';
import { validate } from '../middleware/validate';
import { runRetentionSchema, retentionRunsQuerySchema } from '../validators/retention.validator';
import { run, runs } from '../controllers/retention.controller';

const router = Router();

router.get('/runs', validate({ query: retentionRunsQuerySchema }), runs);
router.post('/run', validate({ body: runRetentionSchema }), run);

export default router;
