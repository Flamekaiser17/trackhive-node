import { z } from 'zod';

/**
 * Reusable Zod request body validation middleware.
 * Returns HTTP 400 with structured validation issues on invalid payloads.
 */
export function validateBody(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      const issues = result.error.issues.map((i) => ({
        field: i.path.join('.') || 'body',
        message: i.message,
      }));
      return res.status(400).json({
        error: issues[0]?.message || 'Invalid request payload',
        details: issues,
      });
    }
    req.body = result.data;
    return next();
  };
}

export const authSchemas = {
  register: z.object({
    email: z.string({ required_error: 'Email is required' }).trim().email('Invalid email format'),
    password: z
      .string({ required_error: 'Password is required' })
      .min(6, 'Password must be at least 6 characters long')
      .max(128, 'Password is too long'),
  }),
  login: z.object({
    email: z.string({ required_error: 'Email is required' }).trim().email('Invalid email format'),
    password: z.string({ required_error: 'Password is required' }).min(1, 'Password is required'),
  }),
  refresh: z.object({
    refresh: z.string({ required_error: 'Refresh token is required' }).min(1, 'Refresh token is required'),
  }),
};

export const orderSchemas = {
  createOrder: z.object({
    pickupLat: z.coerce.number().min(-90, 'pickupLat out of range').max(90, 'pickupLat out of range'),
    pickupLng: z.coerce.number().min(-180, 'pickupLng out of range').max(180, 'pickupLng out of range'),
    dropLat: z.coerce.number().min(-90, 'dropLat out of range').max(90, 'dropLat out of range'),
    dropLng: z.coerce.number().min(-180, 'dropLng out of range').max(180, 'dropLng out of range'),
  }),
  assignOrder: z.object({
    agentId: z.string({ required_error: 'agentId is required' }).uuid('agentId must be a valid UUID'),
  }),
};

export const agentSchemas = {
  updateTelemetry: z.object({
    lat: z.coerce.number().min(-90).max(90).optional(),
    lng: z.coerce.number().min(-180).max(180).optional(),
    speed: z.coerce.number().min(0).max(300).optional().default(0),
    batteryLevel: z.coerce.number().int().min(0).max(100).optional().default(100),
    status: z.enum(['AVAILABLE', 'BUSY', 'OFFLINE']).optional(),
  }),
};
