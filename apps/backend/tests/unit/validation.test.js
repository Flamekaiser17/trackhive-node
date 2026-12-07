process.env.NODE_ENV = 'test';

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { validateBody, authSchemas, orderSchemas, agentSchemas } from '../../src/middlewares/validate.middleware.js';

function runValidation(schema, body) {
  const req = { body };
  let nextCalled = false;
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
  validateBody(schema)(req, res, () => {
    nextCalled = true;
  });
  return { req, res, nextCalled };
}

describe('Zod Request Validation Middleware', () => {
  it('validates authSchemas.register', () => {
    const bad = runValidation(authSchemas.register, { email: 'not-an-email', password: '123' });
    assert.equal(bad.nextCalled, false);
    assert.equal(bad.res.statusCode, 400);

    const good = runValidation(authSchemas.register, { email: ' driver@trackhive.io ', password: 'password123' });
    assert.equal(good.nextCalled, true);
    assert.equal(good.req.body.email, 'driver@trackhive.io');
  });

  it('validates orderSchemas.createOrder coordinate bounds & coercion', () => {
    const outOfRange = runValidation(orderSchemas.createOrder, {
      pickupLat: 120,
      pickupLng: 77.2,
      dropLat: 28.6,
      dropLng: 77.3,
    });
    assert.equal(outOfRange.nextCalled, false);
    assert.equal(outOfRange.res.statusCode, 400);

    const valid = runValidation(orderSchemas.createOrder, {
      pickupLat: '28.6315',
      pickupLng: '77.2167',
      dropLat: 28.5494,
      dropLng: 77.2001,
    });
    assert.equal(valid.nextCalled, true);
    assert.equal(valid.req.body.pickupLat, 28.6315);
  });

  it('validates orderSchemas.assignOrder requires UUID agentId', () => {
    const bad = runValidation(orderSchemas.assignOrder, { agentId: 'not-a-uuid' });
    assert.equal(bad.res.statusCode, 400);

    const good = runValidation(orderSchemas.assignOrder, {
      agentId: '550e8400-e29b-41d4-a716-446655440000',
    });
    assert.equal(good.nextCalled, true);
  });

  it('validates agentSchemas.updateTelemetry bounds', () => {
    const badBattery = runValidation(agentSchemas.updateTelemetry, { batteryLevel: 150 });
    assert.equal(badBattery.res.statusCode, 400);

    const good = runValidation(agentSchemas.updateTelemetry, { speed: 42.5, status: 'AVAILABLE' });
    assert.equal(good.nextCalled, true);
    assert.equal(good.req.body.batteryLevel, 100);
  });
});
