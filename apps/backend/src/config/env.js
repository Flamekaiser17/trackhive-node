import 'dotenv/config';
import crypto from 'crypto';

const isProduction = process.env.NODE_ENV === 'production';

function resolveSecret(envName, fallbackLabel) {
  const value = process.env[envName]?.trim();

  if (!value) {
    if (isProduction) {
      throw new Error(`FATAL: ${envName} environment variable is required in production.`);
    }
    console.warn(`[Config] ${envName} not set in non-production; generated ephemeral ${fallbackLabel} key for this process.`);
    return crypto.randomBytes(32).toString('hex');
  }

  if (isProduction && value.length < 16) {
    throw new Error(`FATAL: ${envName} must be at least 16 characters long in production.`);
  }

  return value;
}

export const JWT_SECRET = resolveSecret('JWT_SECRET', 'access');
export const JWT_REFRESH_SECRET = resolveSecret('JWT_REFRESH_SECRET', 'refresh');

export default { JWT_SECRET, JWT_REFRESH_SECRET };
