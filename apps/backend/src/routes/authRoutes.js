import { Router } from 'express';
import { authController } from '../controllers/authController.js';
import { authLimiter } from '../middlewares/rateLimit.middleware.js';
import { validateBody, authSchemas } from '../middlewares/validate.middleware.js';

const router = Router();

// Registration (rate-limited + Zod validated)
router.post('/register', authLimiter, validateBody(authSchemas.register), authController.register);
router.post('/register/', authLimiter, validateBody(authSchemas.register), authController.register);

// Login (rate-limited + Zod validated)
router.post('/login', authLimiter, validateBody(authSchemas.login), authController.login);
router.post('/login/', authLimiter, validateBody(authSchemas.login), authController.login);

// Token Refresh (Zod validated)
router.post('/refresh', validateBody(authSchemas.refresh), authController.refresh);
router.post('/refresh/', validateBody(authSchemas.refresh), authController.refresh);

// Logout (Redis token blacklist revocation)
router.post('/logout', authController.logout);
router.post('/logout/', authController.logout);

// Demo Login
router.post('/demo', authController.demo);
router.post('/demo/', authController.demo);

// Profile
router.get('/profile', authController.profile);
router.get('/profile/', authController.profile);

export default router;
