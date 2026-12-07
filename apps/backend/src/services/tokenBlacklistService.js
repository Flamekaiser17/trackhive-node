import redis from '../config/redis.js';

const BLACKLIST_PREFIX = 'bl';

/**
 * Revoke a JWT token by storing its unique `jti` in Redis until its natural expiry.
 * Gracefully degrades if Redis is temporarily unavailable.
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
 * @param {'access'|'refresh'} type
 * @param {string} jti
 * @returns {Promise<boolean>}
 */
export async function isTokenRevoked(type, jti) {
  if (!jti) return false;
  try {
    if (redis.status !== 'ready') return false;
    const exists = await redis.get(`${BLACKLIST_PREFIX}:${type}:${jti}`);
    return exists === '1';
  } catch (err) {
    console.warn(`[TokenBlacklist] Blacklist check skipped (${err.message})`);
    return false;
  }
}

export default { revokeToken, isTokenRevoked };
