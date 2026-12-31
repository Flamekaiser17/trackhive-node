import { Server } from 'socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import jwt from 'jsonwebtoken';
import geoService from '../services/geoService.js';
import prisma from '../config/prisma.js';
import redis from '../config/redis.js';
import { JWT_SECRET } from '../config/env.js';
import { anomalyQueue } from '../queues/anomalyQueue.js';
import { isTokenRevoked } from '../services/tokenBlacklistService.js';
import { activeWsConnections } from '../utils/metrics.js';

/**
 * Resolves and verifies user identity & role strictly from signed JWT token.
 * Rejects revoked/logged-out tokens via Redis blacklist.
 * @param {string} token
 * @returns {Promise<object|null>}
 */
async function resolveUserFromToken(token) {
  if (!token || typeof token !== 'string') return null;
  const cleanToken = token.replace(/^Bearer\s+/i, '').trim();
  if (!cleanToken) return null;

  try {
    const decoded = jwt.verify(cleanToken, JWT_SECRET);
    if (!decoded?.id) return null;
    if (decoded.jti && (await isTokenRevoked('access', decoded.jti))) return null;

    const user = await prisma.user.findUnique({
      where: { id: decoded.id },
      include: { deliveryAgent: true },
    });
    return user;
  } catch (err) {
    return null;
  }
}

/**
 * Checks whether an authenticated socket user is authorized to emit telemetry/status
 * updates for a given target agentId (ADMIN or the owning AGENT).
 */
export function canActForAgent(user, targetAgentId) {
  if (!user || !targetAgentId) return false;
  if (user.role === 'ADMIN') return true;
  return user.role === 'AGENT' && user.deliveryAgent?.id === targetAgentId;
}

/**
 * Real-Time Telemetry Socket Gateway with:
 *  - Redis Pub/Sub Adapter (@socket.io/redis-adapter) for horizontal multi-node scaling
 *  - Handshake JWT Authentication Middleware
 *  - RBAC Room & Event Authorization (join:room, agent:telemetry, agent:status_change)
 * @param {import('http').Server} httpServer
 */
export function setupTelemetrySocket(httpServer) {
  const io = new Server(httpServer, {
    cors: {
      origin: '*',
      methods: ['GET', 'POST'],
    },
  });

  // Attach Redis Pub/Sub adapter so rooms & broadcasts work across multiple server instances
  if (process.env.NODE_ENV !== 'test') {
    try {
      const pubClient = redis.duplicate();
      const subClient = redis.duplicate();
      pubClient.on('error', (err) => console.error('[Socket Redis Pub Error]:', err.message));
      subClient.on('error', (err) => console.error('[Socket Redis Sub Error]:', err.message));
      io.adapter(createAdapter(pubClient, subClient));
      console.log('[Socket.io] Redis Pub/Sub adapter attached for horizontal scaling');
    } catch (err) {
      console.warn('[Socket.io] Redis Pub/Sub adapter skipped:', err.message);
    }
  }

  /**
   * 🛡️ Socket Handshake Authentication Middleware
   */
  io.use(async (socket, next) => {
    try {
      const token =
        socket.handshake.auth?.token ||
        socket.handshake.headers?.authorization ||
        socket.handshake.query?.token;

      const user = await resolveUserFromToken(token);
      socket.user = user;

      if (user) {
        console.log(`[Socket.io Auth] Authenticated connection from ${user.email} (Role: ${user.role}) [Socket: ${socket.id}]`);
      } else {
        console.log(`[Socket.io Auth] Unauthenticated connection [Socket: ${socket.id}]`);
      }

      next();
    } catch (err) {
      console.error('[Socket.io Auth Middleware Error]:', err.message);
      next();
    }
  });

  io.on('connection', (socket) => {
    activeWsConnections.inc();
    console.log(`[Socket.io] Client connected: ${socket.id}`);

    const handleJoinRoom = (roomName) => {
      if (!roomName || typeof roomName !== 'string') return;
      const user = socket.user;

      if (roomName === 'room:admin') {
        if (!user || user.role !== 'ADMIN') {
          console.warn(
            `[Socket.io Security Alert] Blocked unauthorized attempt to join room:admin by socket ${socket.id} (User: ${user?.email || 'Anonymous'})`
          );
          return socket.emit('error', {
            code: 'UNAUTHORIZED',
            message: 'Access Denied: Admin role required to join room:admin',
          });
        }
      }

      if (roomName.startsWith('agent:')) {
        const targetAgentId = roomName.replace(/^agent:/, '');
        if (!canActForAgent(user, targetAgentId)) {
          console.warn(
            `[Socket.io Security Alert] Blocked cross-tenant eavesdropping: Socket ${socket.id} attempted to join ${roomName}`
          );
          return socket.emit('error', {
            code: 'UNAUTHORIZED',
            message: 'Access Denied: Cannot join private channels of other delivery agents',
          });
        }
      }

      socket.join(roomName);
      console.log(`[Socket.io] Socket ${socket.id} (${user?.role || 'GUEST'}:${user?.email || 'anon'}) authorized & joined: ${roomName}`);
      socket.emit('joined', { room: roomName, role: user?.role || 'GUEST' });
    };

    socket.on('join:room', handleJoinRoom);
    socket.on('join', (data) => {
      const room = typeof data === 'string' ? data : data?.room;
      if (room) handleJoinRoom(room);
    });

    /**
     * Event: agent:telemetry (Protected by Auth + RBAC/Ownership)
     * Payload: { agentId, lat, lng, speed, battery }
     */
    socket.on('agent:telemetry', async (data) => {
      try {
        const { agentId, lat, lng, speed = 0, battery = 100 } = data || {};

        if (!agentId || lat === undefined || lng === undefined) {
          return socket.emit('error', { message: 'agentId, lat, and lng are required' });
        }

        if (!canActForAgent(socket.user, agentId)) {
          console.warn(
            `[Socket.io Security Alert] Blocked unauthorized agent:telemetry for ${agentId} from socket ${socket.id} (User: ${socket.user?.email || 'Anonymous'})`
          );
          return socket.emit('error', {
            code: 'UNAUTHORIZED',
            message: 'Access Denied: Not authorized to publish telemetry for this agent',
          });
        }

        // 1. Hot state update in Upstash Redis (GEOADD + Hash with TTL)
        await geoService.updateAgentLocation(agentId, lat, lng, speed, battery);

        const telemetryPayload = {
          agentId,
          lat,
          lng,
          speed,
          battery,
          timestamp: Date.now(),
        };

        // 2. Broadcast moved event to command center admin room & agent's room (via Redis Pub/Sub across nodes)
        io.to('room:admin').emit('fleet:agent_moved', telemetryPayload);
        io.to(`agent:${agentId}`).emit('agent:telemetry_ack', telemetryPayload);

        // 3. Speed Anomaly Trigger (> 100 km/h) -> Dispatch to BullMQ
        if (speed > 100) {
          console.warn(`[Telemetry] High speed anomaly detected for agent ${agentId}: ${speed} km/h`);
          await anomalyQueue.add('detect-anomaly', {
            agentId,
            type: 'SPEED_ANOMALY',
            speed,
            lat,
            lng,
            detectedAt: new Date().toISOString(),
          });
        }
      } catch (err) {
        console.error('[Socket.io] Telemetry error:', err.message);
      }
    });

    /**
     * Event: agent:status_change (Protected by Auth + RBAC/Ownership)
     * Payload: { agentId, status } ('AVAILABLE' | 'BUSY' | 'OFFLINE')
     */
    socket.on('agent:status_change', async (data) => {
      try {
        const { agentId, status } = data || {};
        const validStatuses = ['AVAILABLE', 'BUSY', 'OFFLINE'];

        if (!agentId || !validStatuses.includes(status)) {
          return socket.emit('error', { message: `Invalid status. Must be one of: ${validStatuses.join(', ')}` });
        }

        if (!canActForAgent(socket.user, agentId)) {
          console.warn(
            `[Socket.io Security Alert] Blocked unauthorized agent:status_change for ${agentId} from socket ${socket.id} (User: ${socket.user?.email || 'Anonymous'})`
          );
          return socket.emit('error', {
            code: 'UNAUTHORIZED',
            message: 'Access Denied: Not authorized to update status for this agent',
          });
        }

        if (status === 'OFFLINE') {
          await geoService.removeAgentLocation(agentId);
        }

        try {
          const agent = await prisma.deliveryAgent.findUnique({ where: { id: agentId } });
          if (agent) {
            await prisma.deliveryAgent.update({
              where: { id: agentId },
              data: { status },
            });
          }
        } catch (dbErr) {
          console.warn(`[Socket.io] DB agent status update skipped: ${dbErr.message}`);
        }

        const statusPayload = {
          agentId,
          status,
          timestamp: Date.now(),
        };

        io.to('room:admin').emit('fleet:status_updated', statusPayload);
        io.to(`agent:${agentId}`).emit('agent:status_ack', statusPayload);
        console.log(`[Socket.io] Agent ${agentId} status updated to: ${status}`);
      } catch (err) {
        console.error('[Socket.io] Status change error:', err.message);
      }
    });

    socket.on('disconnect', (reason) => {
      activeWsConnections.dec();
      console.log(`[Socket.io] Client disconnected: ${socket.id} (${reason})`);
    });
  });

  return io;
}

export default setupTelemetrySocket;
