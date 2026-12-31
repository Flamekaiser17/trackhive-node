import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import apiRouter from './routes/index.js';
import healthRoutes from './routes/healthRoutes.js';
import { authController } from './controllers/authController.js';
import errorHandler from './middlewares/error.middleware.js';
import { apiLimiter } from './middlewares/rateLimit.middleware.js';
import { metricsMiddleware, metricsHandler } from './utils/metrics.js';

const app = express();

app.use(helmet({ crossOriginResourcePolicy: false }));
app.use(cors({
  origin: '*',
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
}));
app.use(express.json({ limit: '1mb' }));
app.use(metricsMiddleware);

// Root-level healthcheck & Prometheus metrics routes
app.use('/health', healthRoutes);
app.get('/metrics', metricsHandler);
app.get('/metrics/', metricsHandler);

// Fast-demo endpoint support
app.post('/demo', authController.demo);
app.post('/demo/', authController.demo);

// Root Welcome & Discovery route
app.get('/', (req, res) => {
  res.status(200).json({
    service: 'TrackHive Real-Time Telemetry Engine',
    version: '2.0.0',
    status: 'online',
    timestamp: new Date().toISOString(),
    endpoints: {
      health: '/health',
      metrics: '/metrics',
      auth: '/api/auth',
      orders: '/api/orders',
      agents: '/api/agents',
      anomalies: '/api/anomalies',
      simulate: '/api/simulate'
    }
  });
});

// Mount modular API routes (with general API rate limiting)
app.use('/api', apiLimiter, apiRouter);

// Global Error Handler Middleware (MUST be mounted after all routes)
app.use(errorHandler);

export default app;
