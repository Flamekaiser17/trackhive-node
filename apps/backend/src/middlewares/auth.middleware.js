import jwt from 'jsonwebtoken';
import prisma from '../config/prisma.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const JWT_SECRET = process.env.JWT_SECRET || 'trackhive_super_secret_jwt_access_key_2026_production';

/**
 * auth.middleware.js
 * Strict JWT Bearer verification middleware.
 * Verifies cryptographic signature & expiration, resolves user from Prisma, and attaches to req.user.
 */
export const verifyJWT = asyncHandler(async (req, res, next) => {
  const authHeader = req.headers.authorization || req.header('Authorization') || '';
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new ApiError(401, 'Unauthorized request: Missing or invalid authorization token');
  }

  const token = authHeader.replace(/^Bearer\s+/, '').trim();
  if (!token) {
    throw new ApiError(401, 'Invalid authorization token');
  }

  let decoded;
  try {
    decoded = jwt.verify(token, JWT_SECRET);
  } catch (err) {
    throw new ApiError(401, 'Session expired or invalid token. Please log in again.');
  }

  const user = await prisma.user.findUnique({
    where: { id: decoded.id },
    include: { deliveryAgent: true },
  });

  if (!user) {
    throw new ApiError(401, 'User account associated with this token could not be found');
  }

  req.user = user;
  next();
});

export default verifyJWT;
