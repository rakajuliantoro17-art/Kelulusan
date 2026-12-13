"use strict";

const FIXED_WINDOW_SCRIPT = [
  "local current = redis.call('INCR', KEYS[1])",
  "if current == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end",
  "local ttl = redis.call('TTL', KEYS[1])",
  "if current <= tonumber(ARGV[2]) then return {1, ttl} end",
  "return {0, ttl}"
].join("\n");

function fail(code, status = 503) {
  return Object.assign(new Error(code), { code, status });
}

/**
 * Adapt a Redis-compatible eval(script, keys, args) client to the
 * createDistributedRateLimiter consume() contract.
 *
 * The Lua script performs INCR, first-hit expiry, and limit evaluation in one
 * atomic Redis execution. No in-memory fallback is provided.
 */
function createRedisFixedWindowConsumer({ eval: evaluate } = {}) {
  if (typeof evaluate !== "function") {
    throw fail("rate_limit_redis_eval_required", 500);
  }

  return async function consume({ key, limit, windowSeconds } = {}) {
    if (typeof key !== "string" || !/^pintuku:integration:(?:kesiswaan|tu|humas):[A-Za-z0-9_-]{32,128}$/.test(key) ||
        !Number.isSafeInteger(limit) || limit < 1 || limit > 10000 ||
        !Number.isSafeInteger(windowSeconds) || windowSeconds < 1 || windowSeconds > 86400) {
      throw fail("rate_limit_store_input_invalid", 500);
    }

    let result;
    try {
      result = await evaluate(FIXED_WINDOW_SCRIPT, [key], [String(windowSeconds), String(limit)]);
    } catch (_) {
      throw fail("rate_limit_store_unavailable");
    }

    if (!Array.isArray(result) || result.length !== 2 ||
        ![0, 1].includes(Number(result[0])) ||
        !Number.isSafeInteger(Number(result[1])) || Number(result[1]) < 0) {
      throw fail("rate_limit_store_response_invalid");
    }

    const ttl = Math.max(1, Math.min(Number(result[1]), windowSeconds));
    return Object.freeze({ allowed: Number(result[0]) === 1, retryAfterSeconds: ttl });
  };
}

module.exports = { FIXED_WINDOW_SCRIPT, createRedisFixedWindowConsumer };
