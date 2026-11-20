import { Router } from 'express';
import { validate } from '../middleware/validate';
import { changePasswordSchema } from '../validators/auth.validator';
import { me, changePassword } from '../controllers/auth.controller';

/**
 * Self-service account surface for whichever role is signed in (admin or
 * staff): profile + password change. Mounted with CSRF + auth at the prefix.
 * Kept separate from `/auth` because that prefix is deliberately unauthenticated
 * (setup/login) and therefore has no CSRF guard.
 */
const router = Router();

router.get('/', me);
router.post('/change-password', validate({ body: changePasswordSchema }), changePassword);

export default router;
