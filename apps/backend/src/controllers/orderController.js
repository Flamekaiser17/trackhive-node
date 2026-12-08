import prisma from '../config/prisma.js';
import { autoAssignOrder } from '../services/dispatchService.js';
import { getOrSetCache, invalidateCache } from '../services/cacheService.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const orderController = {
  /**
   * POST /api/orders
   * Create a new delivery order with pickup & drop coordinates.
   */
  createOrder: asyncHandler(async (req, res) => {
    const { pickupLat, pickupLng, dropLat, dropLng } = req.body;

    if (
      pickupLat === undefined ||
      pickupLng === undefined ||
      dropLat === undefined ||
      dropLng === undefined
    ) {
      throw new ApiError(400, 'Coordinates required: pickupLat, pickupLng, dropLat, dropLng');
    }

    const order = await prisma.order.create({
      data: {
        pickupLat: parseFloat(pickupLat),
        pickupLng: parseFloat(pickupLng),
        dropLat: parseFloat(dropLat),
        dropLng: parseFloat(dropLng),
        status: 'CREATED',
      },
      select: {
        id: true,
        status: true,
        pickupLat: true,
        pickupLng: true,
        dropLat: true,
        dropLng: true,
        createdAt: true,
      },
    });

    setImmediate(() => {
      invalidateCache(['cache:orders:recent', 'cache:orders:all']);
    });

    return res.status(201).json({ order });
  }),

  /**
   * POST /api/orders/:orderId/auto-assign
   */
  autoAssign: asyncHandler(async (req, res) => {
    const { orderId } = req.params;

    let result;
    try {
      result = await autoAssignOrder(orderId);
    } catch (error) {
      const isNoAgent =
        error.message.includes('No available agents') ||
        error.message.includes('All nearby agents');
      throw new ApiError(isNoAgent ? 503 : 400, error.message);
    }

    setImmediate(() => {
      invalidateCache(['cache:orders:recent', 'cache:agents:all']);
    });

    return res.status(200).json({
      message: 'Order successfully assigned',
      orderId: result.order.id,
      assignedAgentId: result.agent.id,
      agentEmail: result.agent.user?.email,
      orderStatus: result.order.status,
      agentStatus: result.agent.status,
    });
  }),

  /**
   * POST /api/orders/:orderId/assign
   */
  assignOrder: asyncHandler(async (req, res) => {
    const { orderId } = req.params;
    const { agentId } = req.body;

    if (!agentId) {
      throw new ApiError(400, 'agentId is required');
    }

    const result = await prisma.$transaction(async (tx) => {
      const agent = await tx.deliveryAgent.findUnique({
        where: { id: agentId },
        select: { id: true, status: true },
      });

      if (!agent || agent.status !== 'AVAILABLE') {
        throw new ApiError(400, `Agent ${agentId} is not AVAILABLE`);
      }

      const [updatedOrder, updatedAgent] = await Promise.all([
        tx.order.update({
          where: { id: orderId },
          data: { agentId, status: 'ASSIGNED' },
          select: { id: true, status: true, agentId: true },
        }),
        tx.deliveryAgent.update({
          where: { id: agentId },
          data: { status: 'BUSY' },
          select: { id: true, status: true },
        }),
      ]);

      return { order: updatedOrder, agent: updatedAgent };
    });

    setImmediate(() => {
      invalidateCache(['cache:orders:recent', 'cache:agents:all']);
    });

    return res.status(200).json(result);
  }),

  /**
   * GET /api/orders
   */
  listOrders: asyncHandler(async (req, res) => {
    const limit = Math.min(parseInt(req.query.limit || '50', 10), 100);
    const cacheKey = `cache:orders:limit_${limit}`;

    const data = await getOrSetCache(cacheKey, 10, async () => {
      const orders = await prisma.order.findMany({
        take: limit,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          status: true,
          pickupLat: true,
          pickupLng: true,
          dropLat: true,
          dropLng: true,
          createdAt: true,
          agentId: true,
          agent: {
            select: {
              id: true,
              status: true,
              user: { select: { email: true } },
            },
          },
        },
      });
      return { count: orders.length, orders };
    });

    return res.status(200).json(data);
  }),
};

export default orderController;
