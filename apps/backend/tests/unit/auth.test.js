process.env.NODE_ENV = 'test';

import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

const { default: prisma } = await import('../../src/config/prisma.js');
const { default: redis } = await import('../../src/config/redis.js');
const { authController, generateTokens } = await import('../../src/controllers/authController.js');

function createMockRes() {
  return {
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
}

describe('Auth Controller & JWT Security', () => {
  const originalFindUnique = prisma.user.findUnique;
  const originalCreate = prisma.user.create;
  const originalRedisGet = redis.get;
  const originalRedisSet = redis.set;
  const originalRedisStatusDescriptor = Object.getOwnPropertyDescriptor(redis, 'status');

  beforeEach(() => {
    Object.defineProperty(redis, 'status', { value: 'ready', configurable: true });
    redis.get = async () => null;
    redis.set = async () => 'OK';
  });

  afterEach(() => {
    prisma.user.findUnique = originalFindUnique;
    prisma.user.create = originalCreate;
    redis.get = originalRedisGet;
    redis.set = originalRedisSet;
    if (originalRedisStatusDescriptor) {
      Object.defineProperty(redis, 'status', originalRedisStatusDescriptor);
    }
  });

  it('generateTokens signs distinct Access (15m) and Refresh (7d) JWTs with jti', () => {
    const tokens = generateTokens({ id: 'u-1', email: 'driver@trackhive.io', role: 'AGENT' });
    const accessDecoded = jwt.decode(tokens.access);
    const refreshDecoded = jwt.decode(tokens.refresh);

    assert.equal(accessDecoded.id, 'u-1');
    assert.equal(accessDecoded.role, 'AGENT');
    assert.ok(accessDecoded.jti);
    assert.ok(refreshDecoded.jti);
    assert.notEqual(accessDecoded.jti, refreshDecoded.jti);
    assert.equal(refreshDecoded.role, undefined);
  });

  it('register forces AGENT role even if ADMIN is requested and hashes password', async () => {
    let createdData = null;
    prisma.user.findUnique = async () => null;
    prisma.user.create = async ({ data }) => {
      createdData = data;
      return {
        id: 'new-user-uuid',
        email: data.email,
        role: data.role,
        deliveryAgent: { id: 'agent-uuid' },
      };
    };

    const req = {
      body: { email: '  Driver@TrackHive.io ', password: 'secret123', role: 'ADMIN' },
    };
    const res = createMockRes();

    await authController.register(req, res);

    assert.equal(res.statusCode, 201);
    assert.equal(createdData.email, 'driver@trackhive.io');
    assert.equal(createdData.role, 'AGENT');
    assert.notEqual(createdData.password, 'secret123');
    assert.equal(await bcrypt.compare('secret123', createdData.password), true);
    assert.ok(res.body.access);
    assert.ok(res.body.refresh);
  });

  it('register rejects duplicate email with 409 Conflict', async () => {
    prisma.user.findUnique = async () => ({ id: 'existing-id' });
    const req = { body: { email: 'taken@trackhive.io', password: 'secret123' } };
    const res = createMockRes();

    await authController.register(req, res);
    assert.equal(res.statusCode, 409);
  });

  it('login returns uniform 401 for missing user and wrong password', async () => {
    prisma.user.findUnique = async () => null;
    const res1 = createMockRes();
    await authController.login({ body: { email: 'missing@trackhive.io', password: 'pw' } }, res1);

    const hashedPassword = await bcrypt.hash('correctpass', 4);
    prisma.user.findUnique = async () => ({
      id: 'u-2',
      email: 'real@trackhive.io',
      password: hashedPassword,
      role: 'AGENT',
    });
    const res2 = createMockRes();
    await authController.login({ body: { email: 'real@trackhive.io', password: 'wrong' } }, res2);

    assert.equal(res1.statusCode, 401);
    assert.equal(res2.statusCode, 401);
    assert.equal(res1.body.error, res2.body.error);
  });

  it('refresh rejects legacy refresh-<id> strings and blacklists rotated refresh tokens', async () => {
    const legacyRes = createMockRes();
    await authController.refresh({ body: { refresh: 'refresh-12345' } }, legacyRes);
    assert.equal(legacyRes.statusCode, 401);

    const user = { id: 'u-3', email: 'a@trackhive.io', role: 'ADMIN', deliveryAgent: null };
    const { refresh } = generateTokens(user);
    const decoded = jwt.decode(refresh);

    const revokedSet = new Set();
    redis.get = async (key) => (revokedSet.has(key) ? '1' : null);
    redis.set = async (key) => {
      revokedSet.add(key);
      return 'OK';
    };
    prisma.user.findUnique = async () => user;

    // First refresh succeeds and revokes old jti
    const okRes = createMockRes();
    await authController.refresh({ body: { refresh } }, okRes);
    assert.equal(okRes.statusCode, 200);
    assert.ok(okRes.body.access);
    assert.ok(revokedSet.has(`bl:refresh:${decoded.jti}`));

    // Reusing the same refresh token is blocked
    const replayRes = createMockRes();
    await authController.refresh({ body: { refresh } }, replayRes);
    assert.equal(replayRes.statusCode, 401);
  });
});
