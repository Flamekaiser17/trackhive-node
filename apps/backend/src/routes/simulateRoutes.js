import { Router } from 'express';
import geoService from '../services/geoService.js';
import { getSocketIO } from '../services/dispatchService.js';
import { verifyJWT, requireRole } from '../middlewares/auth.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();
router.use(verifyJWT, requireRole('ADMIN'));
let simulationInterval = null;

router.post(
  ['/start', '/start/'],
  asyncHandler(async (req, res) => {
    const agentCount = Number(req.body.agent_count || 50);

    if (simulationInterval) {
      clearInterval(simulationInterval);
      simulationInterval = null;
    }

    // Coordinates around Central Delhi / Connaught Place
    const baseLat = 28.6315;
    const baseLng = 77.2167;

    // Simulate agent movement telemetry
    simulationInterval = setInterval(async () => {
      const ioInstance = getSocketIO();
      if (!ioInstance) return;

      const randomAgentIndex = Math.floor(Math.random() * Math.min(agentCount, 15)) + 1;
      const agentId = `sim-agent-${randomAgentIndex}`;
      const latOffset = (Math.random() - 0.5) * 0.05;
      const lngOffset = (Math.random() - 0.5) * 0.05;
      const speed = Math.floor(25 + Math.random() * 55);
      const battery = Math.floor(60 + Math.random() * 40);

      const lat = Number((baseLat + latOffset).toFixed(6));
      const lng = Number((baseLng + lngOffset).toFixed(6));

      try {
        await geoService.updateAgentLocation(agentId, lat, lng, speed, battery);
      } catch (_) {}

      ioInstance.to('room:admin').emit('fleet:agent_moved', {
        agentId,
        lat,
        lng,
        speed,
        battery,
        timestamp: Date.now(),
      });
    }, 1500);

    return res.status(200).json({
      status: 'success',
      message: `Chaos Hub simulation active with ${agentCount} nodes`,
      agent_count: agentCount,
    });
  })
);

router.post(['/stop', '/stop/'], (req, res) => {
  if (simulationInterval) {
    clearInterval(simulationInterval);
    simulationInterval = null;
  }
  return res.status(200).json({
    status: 'success',
    message: 'Simulation terminated',
  });
});

export default router;
