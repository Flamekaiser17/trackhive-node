process.env.NODE_ENV = 'test';

import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';

const { default: prisma } = await import('../../src/config/prisma.js');
const { default: redis } = await import('../../src/config/redis.js');
const { verifyJWT, requireRole } = await import('../../src/middlewares/auth.middleware.js');
const { generateTokens } = await import('../../src/controllers/authController.js');
const { agentController } = await import('../../src/controllers/agentController.js');
const { canActForAgent } = await import('../../src/sockets/telemetryGateway.js');
const { isTokenRevoked } = await import('../../src/services/tokenBlacklistService.js');

describe('Auth Middleware, RBAC & Ownership Guards', () => {
  const originalFindUnique = prisma.user.findUnique;
  const originalRedisGet = redis.get;

  afterEach(() => {
    prisma.user.findUnique = originalFindUnique;
    redis.get = originalRedisGet;
  });

  it('verifyJWT rejects missing header and legacy token-admin strings with 401', async () => {
    for (const header of ['', 'Bearer token-admin', 'Bearer invalid.jwt.here']) {
      let caughtErr = null;
      await verifyJWT(
        { headers: { authorization: header }, header: () => header },
        {},
        (err) => {
          caughtErr = err;
        }
      );
      assert.ok(caughtErr, `Expected error for header "${header}"`);
      assert.equal(caughtErr.statusCode, 401);
    }
  });

  it('verifyJWT attaches user for valid JWT and rejects revoked access token', async () => {
    const mockUser = { id: 'user-uuid-1', email: 'ops@trackhive.io', role: 'ADMIN', deliveryAgent: null };
    const { access } = generateTokens(mockUser);
    prisma.user.findUnique = async () => mockUser;
    Object.defineProperty(redis, 'status', { value: 'ready', configurable: true });
    redis.get = async () => null;

    // 1. Valid active token passes
    const req = { headers: { authorization: `Bearer ${access}` }, header: () => `Bearer ${access}` };
    const nextErr = await new Promise((resolve) => verifyJWT(req, {}, resolve));
    assert.equal(nextErr, undefined);
    assert.equal(req.user.email, 'ops@trackhive.io');

    // 2. Revoked access token in Redis is rejected with 401
    redis.get = async () => '1';
    const revokedErr = await new Promise((resolve) => verifyJWT(req, {}, resolve));
    assert.equal(revokedErr.statusCode, 401);
  });

  it('requireRole enforces RBAC (403 for AGENT on ADMIN route, passes for ADMIN)', () => {
    const adminGuard = requireRole('ADMIN');

    let agentErr = null;
    adminGuard({ user: { role: 'AGENT' } }, {}, (err) => {
      agentErr = err;
    });
    assert.equal(agentErr.statusCode, 403);

    let adminErr = 'NOT_CALLED';
    adminGuard({ user: { role: 'ADMIN' } }, {}, (err) => {
      adminErr = err;
    });
    assert.equal(adminErr, undefined);
  });

  it('agentController.updateTelemetry blocks an AGENT from updating another agentId (403)', async () => {
    const req = {
      params: { agentId: 'other-agent-id' },
      user: { role: 'AGENT', deliveryAgent: { id: 'my-agent-id' } },
      body: { speed: 45 },
    };
    const res = {
      statusCode: 200,
      body: null,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(payload) {
        this.body = payload;
        return this;
      },
    };

    const err = await new Promise((resolve) => agentController.updateTelemetry(req, res, resolve));
    assert.equal(err.statusCode, 403);
  });

  it('canActForAgent enforces socket RBAC & agent ownership', () => {
    assert.equal(canActForAgent(null, 'agent-1'), false);
    assert.equal(canActForAgent({ role: 'AGENT', deliveryAgent: { id: 'agent-1' } }, 'agent-2'), false);
    assert.equal(canActForAgent({ role: 'AGENT', deliveryAgent: { id: 'agent-1' } }, 'agent-1'), true);
    assert.equal(canActForAgent({ role: 'ADMIN' }, 'agent-2'), true);
  });

  it('isTokenRevoked fails closed with 503 when Redis is unavailable and fail-closed is enabled', async () => {
    const prevFlag = process.env.TOKEN_BLACKLIST_FAIL_CLOSED;
    process.env.TOKEN_BLACKLIST_FAIL_CLOSED = 'true';
    const originalStatus = Object.getOwnPropertyDescriptor(redis, 'status');
    Object.defineProperty(redis, 'status', { value: 'end', configurable: true });

    try {
      await assert.rejects(
        () => isTokenRevoked('access', 'some-jti'),
        (err) => err.statusCode === 503
      );
    } finally {
      process.env.TOKEN_BLACKLIST_FAIL_CLOSED = prevFlag;
      if (originalStatus) Object.defineProperty(redis, 'status', originalStatus);
    }
  });
});
