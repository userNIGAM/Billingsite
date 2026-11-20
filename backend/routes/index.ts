import { Router } from 'express';
import { csrfProtection } from '../middleware/csrf';
import { requireAdmin, requireAuth } from '../middleware/auth';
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
// reach. The shared read surfaces staff DO need (menu, customer search,
// orders, their own submissions) stay open to both signed-in roles and apply
// per-route guards where a mutation needs to stay admin-only.
router.use('/me', csrfProtection, requireAuth, meRoutes);
router.use('/khatas', csrfProtection, requireAuth, requireAdmin, khataRoutes);
router.use('/bosses', csrfProtection, requireAuth, requireAdmin, bossRoutes);
router.use('/offices', csrfProtection, requireAuth, requireAdmin, officeRoutes);
router.use('/staff', csrfProtection, requireAuth, requireAdmin, staffRoutes);
router.use('/staff-users', csrfProtection, requireAuth, requireAdmin, staffUserRoutes);
router.use('/items', csrfProtection, requireAuth, itemRoutes);
router.use('/customers', csrfProtection, requireAuth, customerRoutes);
router.use('/consumption', csrfProtection, requireAuth, consumptionRoutes);
router.use('/orders', csrfProtection, requireAuth, orderRoutes);
router.use('/visitor-orders', csrfProtection, requireAuth, visitorOrderRoutes);
router.use('/payment-requests', csrfProtection, requireAuth, paymentRequestRoutes);
router.use('/customer-requests', csrfProtection, requireAuth, customerRequestRoutes);
router.use('/bills', csrfProtection, requireAuth, billRoutes);
router.use('/payments', csrfProtection, requireAuth, paymentRoutes);
router.use('/expenses', csrfProtection, requireAuth, requireAdmin, expenseRoutes);
router.use('/expense-categories', csrfProtection, requireAuth, requireAdmin, expenseCategoryRoutes);
router.use('/dashboard', csrfProtection, requireAuth, requireAdmin, dashboardRoutes);
router.use('/analytics', csrfProtection, requireAuth, requireAdmin, analyticsRoutes);
router.use('/retention', csrfProtection, requireAuth, requireAdmin, retentionRoutes);
router.use('/reports', csrfProtection, requireAuth, requireAdmin, reportRoutes);
router.use('/settings', csrfProtection, requireAuth, requireAdmin, settingsRoutes);
router.use('/audit-logs', csrfProtection, requireAuth, requireAdmin, auditLogRoutes);

export default router;
