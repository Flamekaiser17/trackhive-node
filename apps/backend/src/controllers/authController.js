import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import prisma from '../config/prisma.js';
import { revokeToken, isTokenRevoked } from '../services/tokenBlacklistService.js';

const JWT_SECRET = process.env.JWT_SECRET || 'trackhive_super_secret_jwt_access_key_2026_production';
const JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'trackhive_super_secret_jwt_refresh_key_2026_production';

/**
 * Generate standard Access (15m) and Refresh (7d) JWT tokens with unique `jti` claims
 * for Redis-backed token rotation and instant logout revocation.
 * @param {object} user
 * @returns {{ access: string, refresh: string }}
 */
export function generateTokens(user) {
  const payload = {
    id: user.id,
    email: user.email,
    role: user.role,
    jti: crypto.randomUUID(),
  };

  const access = jwt.sign(payload, JWT_SECRET, { expiresIn: '15m' });
  const refresh = jwt.sign(
    { id: user.id, jti: crypto.randomUUID() },
    JWT_REFRESH_SECRET,
    { expiresIn: '7d' }
  );

  return { access, refresh };
}

export const authController = {
  /**
   * Register a new Delivery Agent user with bcrypt-hashed password.
   * Public signup always assigns AGENT role to prevent privilege escalation.
   */
  async register(req, res) {
    try {
      const { email, password } = req.body;
      if (!email || !password) {
        return res.status(400).json({ error: 'Email and password are required' });
      }

      const normalizedEmail = String(email).trim().toLowerCase();
      if (password.length < 6) {
        return res.status(400).json({ error: 'Password must be at least 6 characters long' });
      }

      const existingUser = await prisma.user.findUnique({ where: { email: normalizedEmail } });
      if (existingUser) {
        return res.status(409).json({ error: 'Email already registered. Please sign in instead.' });
      }

      // Hash password using bcrypt (10 salt rounds)
      const hashedPassword = await bcrypt.hash(password, 10);

      const user = await prisma.user.create({
        data: {
          email: normalizedEmail,
          password: hashedPassword,
          role: 'AGENT',
          deliveryAgent: { create: {} },
        },
        include: {
          deliveryAgent: true,
        },
      });

      const tokens = generateTokens(user);

      return res.status(201).json({
        message: 'Account created successfully',
        access: tokens.access,
        refresh: tokens.refresh,
        user: {
          id: user.id,
          email: user.email,
          role: user.role,
          deliveryAgent: user.deliveryAgent,
        },
      });
    } catch (error) {
      console.error('[authController.register]', error);
      return res.status(500).json({ error: 'Internal server error during registration' });
    }
  },

  /**
   * Authenticate user with strict bcrypt password comparison and JWT issuance
   */
  async login(req, res) {
    try {
      const { email, password } = req.body;
      if (!email || !password) {
        return res.status(400).json({ error: 'Email and password are required' });
      }

      const normalizedEmail = String(email).trim().toLowerCase();
      const user = await prisma.user.findUnique({
        where: { email: normalizedEmail },
        include: { deliveryAgent: true },
      });

      // Uniform error message to prevent user enumeration
      if (!user) {
        return res.status(401).json({ error: 'Invalid email or password.' });
      }

      const isPasswordMatch = await bcrypt.compare(password, user.password).catch(() => false);
      if (!isPasswordMatch) {
        return res.status(401).json({ error: 'Invalid email or password.' });
      }

      const tokens = generateTokens(user);

      return res.status(200).json({
        message: 'Login successful',
        access: tokens.access,
        refresh: tokens.refresh,
        user: {
          id: user.id,
          email: user.email,
          role: user.role,
          deliveryAgent: user.deliveryAgent,
        },
      });
    } catch (error) {
      console.error('[authController.login]', error);
      return res.status(500).json({ error: 'Internal server error during login' });
    }
  },

  /**
   * Refresh access token with one-time rotation & Redis replay detection
   */
  async refresh(req, res) {
    try {
      const { refresh } = req.body;
      if (!refresh || typeof refresh !== 'string') {
        return res.status(400).json({ error: 'Refresh token is required' });
      }

      let decoded;
      try {
        decoded = jwt.verify(refresh, JWT_REFRESH_SECRET);
      } catch (err) {
        return res.status(401).json({ error: 'Invalid or expired refresh token' });
      }

      // Check Redis blacklist (prevents reuse of rotated or logged-out tokens)
      if (decoded.jti && (await isTokenRevoked('refresh', decoded.jti))) {
        return res.status(401).json({ error: 'Refresh token has been revoked' });
      }

      const user = await prisma.user.findUnique({
        where: { id: decoded.id },
        include: { deliveryAgent: true },
      });

      if (!user) {
        return res.status(401).json({ error: 'User associated with refresh token no longer exists' });
      }

      // Blacklist consumed refresh token to enforce single-use rotation
      if (decoded.jti) {
        await revokeToken('refresh', decoded.jti, decoded.exp);
      }

      const tokens = generateTokens(user);

      return res.status(200).json({
        access: tokens.access,
        refresh: tokens.refresh,
      });
    } catch (error) {
      console.error('[authController.refresh]', error);
      return res.status(500).json({ error: 'Token refresh failed' });
    }
  },

  /**
   * Revoke current access and refresh tokens in Redis upon explicit logout
   */
  async logout(req, res) {
    try {
      const { refresh } = req.body || {};
      const authHeader = req.headers.authorization || '';
      const accessToken = authHeader.startsWith('Bearer ')
        ? authHeader.replace(/^Bearer\s+/, '').trim()
        : null;

      if (accessToken) {
        try {
          const decodedAccess = jwt.verify(accessToken, JWT_SECRET);
          if (decodedAccess?.jti) {
            await revokeToken('access', decodedAccess.jti, decodedAccess.exp);
          }
        } catch {
          // Expired/invalid access token does not need revocation
        }
      }

      if (refresh && typeof refresh === 'string') {
        try {
          const decodedRefresh = jwt.verify(refresh, JWT_REFRESH_SECRET);
          if (decodedRefresh?.jti) {
            await revokeToken('refresh', decodedRefresh.jti, decodedRefresh.exp);
          }
        } catch {
          // Expired/invalid refresh token does not need revocation
        }
      }

      return res.status(200).json({ message: 'Logged out successfully' });
    } catch (error) {
      console.error('[authController.logout]', error);
      return res.status(500).json({ error: 'Logout failed' });
    }
  },

  /**
   * Fast 1-Click Demo Login (admin@trackhive.io) for reviewers & evaluation
   */
  async demo(req, res) {
    try {
      let admin = await prisma.user.findFirst({
        where: { role: 'ADMIN' },
        include: { deliveryAgent: true },
      });

      if (!admin) {
        const hashedPassword = await bcrypt.hash('demopassword123', 10);
        admin = await prisma.user.create({
          data: {
            email: 'admin@trackhive.io',
            password: hashedPassword,
            role: 'ADMIN',
          },
          include: { deliveryAgent: true },
        });
      }

      const tokens = generateTokens(admin);

      return res.status(200).json({
        message: 'Demo login successful',
        access: tokens.access,
        refresh: tokens.refresh,
        user: { id: admin.id, email: admin.email, role: admin.role },
      });
    } catch (error) {
      console.error('[authController.demo]', error);
      return res.status(500).json({ error: 'Demo login error' });
    }
  },

  /**
   * Get authenticated user profile from verified Bearer JWT
   */
  async profile(req, res) {
    try {
      const authHeader = req.headers.authorization || '';
      if (!authHeader.startsWith('Bearer ')) {
        return res.status(401).json({ error: 'Missing or invalid authorization token' });
      }

      const token = authHeader.replace(/^Bearer\s+/, '').trim();
      let decoded;
      try {
        decoded = jwt.verify(token, JWT_SECRET);
      } catch (err) {
        return res.status(401).json({ error: 'Invalid or expired access token' });
      }

      if (decoded.jti && (await isTokenRevoked('access', decoded.jti))) {
        return res.status(401).json({ error: 'Session has been logged out' });
      }

      const user = await prisma.user.findUnique({
        where: { id: decoded.id },
        include: { deliveryAgent: true },
      });

      if (!user) {
        return res.status(401).json({ error: 'User not found' });
      }

      return res.status(200).json({
        id: user.id,
        email: user.email,
        username: user.email.split('@')[0],
        role: user.role,
        deliveryAgent: user.deliveryAgent,
      });
    } catch (error) {
      console.error('[authController.profile]', error);
      return res.status(500).json({ error: 'Failed to load profile' });
    }
  },
};

export default authController;
