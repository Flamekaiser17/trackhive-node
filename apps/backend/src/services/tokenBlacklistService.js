import redis from '../config/redis.js';
import { ApiError } from '../utils/ApiError.js';

const BLACKLIST_PREFIX = 'bl';
const CHECK_TIMEOUT_MS = 1500;

/**
 * Fail-closed when TOKEN_BLACKLIST_FAIL_CLOSED=true or in production (unless explicitly disabled).
 * Fail-closed blocks token verification with 503 if Redis revocation state cannot be verified.
 */
function shouldFailClosed() {
  if (process.env.TOKEN_BLACKLIST_FAIL_CLOSED === 'true') return true;
  if (process.env.TOKEN_BLACKLIST_FAIL_CLOSED === 'false') return false;
  return process.env.NODE_ENV === 'production';
}

/**
 * Revoke a JWT token by storing its unique `jti` in Redis until its natural expiry.
 * @param {'access'|'refresh'} type
 * @param {string} jti
 * @param {number} expEpochSeconds
 */
export async function revokeToken(type, jti, expEpochSeconds) {
  if (!jti) return false;
  try {
    const nowSec = Math.floor(Date.now() / 1000);
    const ttlSeconds = Math.max(1, (expEpochSeconds || nowSec + 900) - nowSec);
    await redis.set(`${BLACKLIST_PREFIX}:${type}:${jti}`, '1', 'EX', ttlSeconds);
    return true;
  } catch (err) {
    console.warn(`[TokenBlacklist] Failed to revoke ${type} token:`, err.message);
    return false;
  }
}

/**
 * Check if a token `jti` has been revoked/blacklisted in Redis.
 * Enforces fail-closed 503 behavior in strict/production mode when Redis is unreachable.
 * @param {'access'|'refresh'} type
 * @param {string} jti
 * @returns {Promise<boolean>}
 */
export async function isTokenRevoked(type, jti) {
  if (!jti) return false;

  const failClosed = shouldFailClosed();

  if (redis.status === 'end' || redis.status === 'close') {
    if (failClosed) {
      throw new ApiError(503, 'Token revocation service unavailable');
    }
    return false;
  }

  try {
    const result = await Promise.race([
      redis.get(`${BLACKLIST_PREFIX}:${type}:${jti}`),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error('Redis blacklist check timed out')), CHECK_TIMEOUT_MS)
      ),
    ]);
    return result === '1';
  } catch (err) {
    if (failClosed) {
      throw new ApiError(503, 'Token revocation service unavailable');
    }
    console.warn(`[TokenBlacklist] Fail-open blacklist check skipped (${err.message})`);
    return false;
  }
}

export default { revokeToken, isTokenRevoked };
