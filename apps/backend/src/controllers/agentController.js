import prisma from '../config/prisma.js';
import geoService from '../services/geoService.js';
import { getOrSetCache, invalidateCache } from '../services/cacheService.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const agentController = {
  /**
   * GET /api/agents
   */
  getAgents: asyncHandler(async (req, res) => {
    const limit = Math.min(parseInt(req.query.limit || '50', 10), 100);
    const cacheKey = `cache:agents:limit_${limit}`;

    const data = await getOrSetCache(cacheKey, 10, async () => {
      const agents = await prisma.deliveryAgent.findMany({
        take: limit,
        select: {
          id: true,
          status: true,
          currentLat: true,
          currentLng: true,
          currentSpeed: true,
          batteryLevel: true,
          isSimulated: true,
          user: {
            select: {
              email: true,
              role: true,
            },
          },
        },
      });
      return { agents };
    });

    return res.status(200).json(data);
  }),

  updateTelemetry: asyncHandler(async (req, res) => {
    const { agentId } = req.params;

    // Prevent an AGENT from spoofing another driver's telemetry
    if (req.user?.role === 'AGENT' && req.user.deliveryAgent?.id !== agentId) {
      throw new ApiError(403, 'Forbidden: Agents can only update their own telemetry');
    }

    const { lat, lng, speed = 0, batteryLevel = 100, status } = req.body;

    const pLat = lat !== undefined ? parseFloat(lat) : undefined;
    const pLng = lng !== undefined ? parseFloat(lng) : undefined;
    const pSpeed = parseFloat(speed);
    const pBattery = parseInt(batteryLevel, 10);

    // 1. Hot state in Redis
    if (pLat !== undefined && pLng !== undefined) {
      geoService.updateAgentLocation(agentId, pLat, pLng, pSpeed, pBattery).catch(() => {});
    }

    // 2. Persistent agent state in PostgreSQL
    const updatedAgent = await prisma.deliveryAgent.update({
      where: { id: agentId },
      data: {
        ...(pLat !== undefined ? { currentLat: pLat } : {}),
        ...(pLng !== undefined ? { currentLng: pLng } : {}),
        currentSpeed: pSpeed,
        batteryLevel: pBattery,
        ...(status ? { status } : {}),
      },
      select: {
        id: true,
        status: true,
        currentLat: true,
        currentLng: true,
        currentSpeed: true,
        batteryLevel: true,
      },
    });

    setImmediate(() => {
      invalidateCache(['cache:agents:limit_50']);
    });

    return res.status(200).json({ agent: updatedAgent });
  }),

  getNearbyAgents: asyncHandler(async (req, res) => {
    const { lat, lng, radius = 5 } = req.query;
    if (!lat || !lng) {
      throw new ApiError(400, 'Latitude and Longitude query params required');
    }

    const nearby = await geoService.getNearbyAvailableAgents(
      parseFloat(lat),
      parseFloat(lng),
      parseFloat(radius)
    );

    return res.status(200).json({ nearby });
  }),
};

export default agentController;
