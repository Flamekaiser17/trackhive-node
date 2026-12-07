import { Router } from 'express';
import { orderController } from '../controllers/orderController.js';
import { verifyJWT, requireRole } from '../middlewares/auth.middleware.js';
import { validateBody, orderSchemas } from '../middlewares/validate.middleware.js';

const router = Router();

// All order routes require a verified JWT session
router.use(verifyJWT);

// GET  /api/orders            — List all orders with agent details
router.get('/', orderController.listOrders);

// POST /api/orders            — Create a new delivery order (Zod validated)
router.post('/', validateBody(orderSchemas.createOrder), orderController.createOrder);

// POST /api/orders/:orderId/auto-assign — Atomic dispatch engine (Admin only)
router.post('/:orderId/auto-assign', requireRole('ADMIN'), orderController.autoAssign);

// POST /api/orders/:orderId/assign      — Manual assignment with ACID tx (Admin only)
router.post(
  '/:orderId/assign',
  requireRole('ADMIN'),
  validateBody(orderSchemas.assignOrder),
  orderController.assignOrder
);

export default router;
