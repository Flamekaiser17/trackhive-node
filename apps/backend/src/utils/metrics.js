import client from 'prom-client';

/**
 * Dedicated Prometheus Registry for TrackHive observability.
 * Isolates metrics from the global default registry and exposes HTTP, Socket.IO,
 * BullMQ, and Node.js runtime metrics for Prometheus / Grafana Cloud scraping.
 */
export const register = new client.Registry();

register.setDefaultLabels({
  service: 'trackhive-backend',
});

// Collect Node.js event loop, heap, GC, and CPU metrics (skipped in unit tests to keep loop clean)
if (process.env.NODE_ENV !== 'test') {
  client.collectDefaultMetrics({ register });
}

export const httpRequestDurationMs = new client.Histogram({
  name: 'http_request_duration_ms',
  help: 'Duration of HTTP requests in milliseconds',
  labelNames: ['method', 'route', 'status_code'],
  buckets: [5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000],
  registers: [register],
});

export const activeWsConnections = new client.Gauge({
  name: 'trackhive_active_ws_connections',
  help: 'Current number of active connected Socket.IO telemetry clients',
  registers: [register],
});

export const bullmqJobsTotal = new client.Counter({
  name: 'trackhive_bullmq_jobs_total',
  help: 'Total BullMQ background jobs processed by queue and status',
  labelNames: ['queue', 'status'],
  registers: [register],
});

/**
 * Normalize Express route labels to prevent high-cardinality label explosion.
 * Matched routes use their parameterized template (e.g. /api/orders/:orderId/auto-assign);
 * unmatched 404 paths collapse into UNMATCHED so arbitrary URLs cannot bloat memory.
 */
export function normalizeRoute(req) {
  if (!req.route?.path) {
    return req.baseUrl ? `${req.baseUrl}/UNMATCHED` : 'UNMATCHED';
  }
  const raw = `${req.baseUrl || ''}${req.route.path}`;
  return raw.length > 1 && raw.endsWith('/') ? raw.slice(0, -1) : raw;
}

/**
 * Lightweight Express middleware recording API request latency on response finish.
 */
export function metricsMiddleware(req, res, next) {
  if (req.path === '/metrics' || req.path === '/metrics/') {
    return next();
  }

  const startNs = process.hrtime.bigint();

  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - startNs) / 1e6;
    httpRequestDurationMs.observe(
      {
        method: req.method,
        route: normalizeRoute(req),
        status_code: String(res.statusCode),
      },
      durationMs
    );
  });

  return next();
}

/**
 * GET /metrics handler serving Prometheus exposition format.
 * Supports optional METRICS_TOKEN bearer protection in production.
 */
export async function metricsHandler(req, res) {
  const requiredToken = process.env.METRICS_TOKEN?.trim();
  if (requiredToken) {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (token !== requiredToken) {
      return res.status(401).json({ error: 'Unauthorized metrics scrape' });
    }
  }

  res.set('Content-Type', register.contentType);
  return res.status(200).send(await register.metrics());
}

export default {
  register,
  httpRequestDurationMs,
  activeWsConnections,
  bullmqJobsTotal,
  normalizeRoute,
  metricsMiddleware,
  metricsHandler,
};
