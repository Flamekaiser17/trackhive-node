process.env.NODE_ENV = 'test';

import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';

const {
  register,
  activeWsConnections,
  bullmqJobsTotal,
  normalizeRoute,
  metricsMiddleware,
  metricsHandler,
} = await import('../../src/utils/metrics.js');

describe('Prometheus Observability (metrics.js)', () => {
  afterEach(() => {
    delete process.env.METRICS_TOKEN;
  });

  it('normalizes matched Express routes and collapses unknown paths to UNMATCHED', () => {
    assert.equal(
      normalizeRoute({ baseUrl: '/api/orders', route: { path: '/:orderId/auto-assign' } }),
      '/api/orders/:orderId/auto-assign'
    );
    assert.equal(normalizeRoute({ baseUrl: '', route: { path: '/health/' } }), '/health');
    assert.equal(normalizeRoute({ baseUrl: '/api', route: undefined }), '/api/UNMATCHED');
    assert.equal(normalizeRoute({ baseUrl: '', route: undefined }), 'UNMATCHED');
  });

  it('metricsMiddleware records HTTP latency on finish and skips /metrics self-scrapes', async () => {
    const reqMatched = {
      method: 'GET',
      path: '/api/orders',
      baseUrl: '/api/orders',
      route: { path: '/' },
    };
    const resMatched = new EventEmitter();
    resMatched.statusCode = 200;

    let nextCalled = false;
    metricsMiddleware(reqMatched, resMatched, () => {
      nextCalled = true;
    });
    assert.equal(nextCalled, true);
    resMatched.emit('finish');

    // /metrics scrape itself should not be observed
    const reqSelf = { method: 'GET', path: '/metrics', baseUrl: '', route: { path: '/metrics' } };
    const resSelf = new EventEmitter();
    resSelf.statusCode = 200;
    metricsMiddleware(reqSelf, resSelf, () => {});
    resSelf.emit('finish');

    const output = await register.metrics();
    assert.match(output, /http_request_duration_ms_count\{.*route="\/api\/orders".*\} 1/);
    assert.doesNotMatch(output, /route="\/metrics"/);
  });

  it('tracks Socket.IO active connections Gauge and BullMQ jobs Counter', async () => {
    activeWsConnections.set(0);
    activeWsConnections.inc();
    activeWsConnections.inc();
    activeWsConnections.dec();

    bullmqJobsTotal.inc({ queue: 'agent-anomalies', status: 'completed' });

    const output = await register.metrics();
    assert.match(output, /trackhive_active_ws_connections\{service="trackhive-backend"\} 1/);
    assert.match(output, /trackhive_bullmq_jobs_total\{.*queue="agent-anomalies",status="completed".*\} 1/);
  });

  it('metricsHandler returns Prometheus exposition text and enforces optional METRICS_TOKEN', async () => {
    const headers = {};
    const res = {
      statusCode: 200,
      body: null,
      set(k, v) {
        headers[k.toLowerCase()] = v;
      },
      status(code) {
        this.statusCode = code;
        return this;
      },
      send(payload) {
        this.body = payload;
        return this;
      },
      json(payload) {
        this.body = payload;
        return this;
      },
    };

    await metricsHandler({ headers: {} }, res);
    assert.equal(res.statusCode, 200);
    assert.ok(headers['content-type'].includes('text/plain'));
    assert.match(res.body, /# TYPE http_request_duration_ms histogram/);

    // Optional token guard
    process.env.METRICS_TOKEN = 'secret-prom-token';
    await metricsHandler({ headers: {} }, res);
    assert.equal(res.statusCode, 401);

    await metricsHandler({ headers: { authorization: 'Bearer secret-prom-token' } }, res);
    assert.equal(res.statusCode, 200);
  });
});
