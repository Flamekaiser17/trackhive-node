import rateLimit from 'express-rate-limit';

const shouldSkipRateLimit = () =>
  process.env.NODE_ENV === 'test' || process.env.DISABLE_RATE_LIMIT === 'true';

/**
 * Strict brute-force protection for authentication endpoints (/login, /register)
 * Limits each IP to 20 attempts per 15-minute window.
 */
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  skip: shouldSkipRateLimit,
  message: {
    error: 'Too many authentication attempts. Please try again after 15 minutes.',
  },
});

/**
 * General API rate limiter for /api/* routes
 * Limits each IP to 300 requests per minute to prevent abuse without blocking polling.
 */
export const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  skip: shouldSkipRateLimit,
  message: {
    error: 'Rate limit exceeded. Please slow down your requests.',
  },
});
