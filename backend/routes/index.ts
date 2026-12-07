import { Router } from 'express';
import { csrfProtection } from '../middleware/csrf';
import { requireAdmin, requireAuth, requireRole } from '../middleware/auth';
import healthRoutes from './health.routes';
import authRoutes from './auth.routes';
import meRoutes from './me.routes';
import khataRoutes from './khata.routes';
import bossRoutes from './boss.routes';
import officeRoutes from './office.routes';
import staffRoutes from './staff.routes';
import itemRoutes from './item.routes';
import customerRoutes from './customer.routes';
import consumptionRoutes from './consumption.routes';
import billRoutes from './bill.routes';
import paymentRoutes from './payment.routes';
import expenseRoutes from './expense.routes';
import expenseCategoryRoutes from './expenseCategory.routes';
import dashboardRoutes from './dashboard.routes';
import reportRoutes from './report.routes';
import settingsRoutes from './settings.routes';
import auditLogRoutes from './auditLog.routes';
import staffUserRoutes from './staffUser.routes';
import kitchenUserRoutes from './kitchenUser.routes';
import orderRoutes from './order.routes';
import visitorOrderRoutes from './visitorOrder.routes';
import paymentRequestRoutes from './paymentRequest.routes';
import customerRequestRoutes from './customerRequest.routes';
import analyticsRoutes from './analytics.routes';
import retentionRoutes from './retention.routes';

const router = Router();

router.use('/health', healthRoutes);
router.use('/auth', authRoutes);

// Every protected resource lives behind both CSRF + auth. Mounting them per
// prefix (not router-wide) keeps unknown routes falling through to the 404
// handler instead of being swallowed by requireAuth.
//
// `requireAdmin` gates the management surfaces a staff account must never
// reach. Shared work surfaces needed by staff stay open to ADMIN/STAFF and
// apply per-route guards where a mutation must stay admin-only. KITCHEN is a
// separate portal role and must not access admin/staff surfaces.
router.use('/me', csrfProtection, requireAuth, meRoutes);
router.use('/khatas', csrfProtection, requireAuth, requireAdmin, khataRoutes);
router.use('/bosses', csrfProtection, requireAuth, requireAdmin, bossRoutes);
router.use('/offices', csrfProtection, requireAuth, requireAdmin, officeRoutes);
router.use('/staff', csrfProtection, requireAuth, requireAdmin, staffRoutes);
router.use('/staff-users', csrfProtection, requireAuth, requireAdmin, staffUserRoutes);
router.use('/kitchen-users', csrfProtection, requireAuth, requireAdmin, kitchenUserRoutes);
router.use('/items', csrfProtection, requireAuth, requireRole('ADMIN', 'STAFF'), itemRoutes);
router.use('/customers', csrfProtection, requireAuth, requireRole('ADMIN', 'STAFF'), customerRoutes);
router.use('/consumption', csrfProtection, requireAuth, requireRole('ADMIN', 'STAFF'), consumptionRoutes);
router.use('/orders', csrfProtection, requireAuth, requireRole('ADMIN', 'STAFF'), orderRoutes);
router.use('/visitor-orders', csrfProtection, requireAuth, requireRole('ADMIN', 'STAFF'), visitorOrderRoutes);
router.use('/payment-requests', csrfProtection, requireAuth, requireRole('ADMIN', 'STAFF'), paymentRequestRoutes);
router.use('/customer-requests', csrfProtection, requireAuth, requireRole('ADMIN', 'STAFF'), customerRequestRoutes);
router.use('/bills', csrfProtection, requireAuth, requireRole('ADMIN', 'STAFF'), billRoutes);
router.use('/payments', csrfProtection, requireAuth, requireRole('ADMIN', 'STAFF'), paymentRoutes);
router.use('/expenses', csrfProtection, requireAuth, requireAdmin, expenseRoutes);
router.use('/expense-categories', csrfProtection, requireAuth, requireAdmin, expenseCategoryRoutes);
router.use('/dashboard', csrfProtection, requireAuth, requireAdmin, dashboardRoutes);
router.use('/analytics', csrfProtection, requireAuth, requireAdmin, analyticsRoutes);
router.use('/retention', csrfProtection, requireAuth, requireAdmin, retentionRoutes);
router.use('/reports', csrfProtection, requireAuth, requireAdmin, reportRoutes);
router.use('/settings', csrfProtection, requireAuth, requireAdmin, settingsRoutes);
router.use('/audit-logs', csrfProtection, requireAuth, requireAdmin, auditLogRoutes);

export default router;
