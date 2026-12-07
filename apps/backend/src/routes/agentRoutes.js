import { Router } from 'express';
import { agentController } from '../controllers/agentController.js';
import { verifyJWT, requireRole } from '../middlewares/auth.middleware.js';
import { validateBody, agentSchemas } from '../middlewares/validate.middleware.js';

const router = Router();

// All fleet/agent routes require a verified JWT session
router.use(verifyJWT);

router.get('/', agentController.getAgents);
router.get('/nearby', agentController.getNearbyAgents);
router.patch(
  '/:agentId/telemetry',
  requireRole('ADMIN', 'AGENT'),
  validateBody(agentSchemas.updateTelemetry),
  agentController.updateTelemetry
);

export default router;
