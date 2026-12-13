"use strict";

const { createDistributedRateLimiter } = require("./rate-limiter");
const { createHmacRateLimitKeyResolver } = require("./hmac-rate-limit-key");
const { createRedisFixedWindowConsumer } = require("./redis-fixed-window-consumer");
const { createUpstashRestEval } = require("./upstash-rest-eval");

/**
 * Compose the Upstash REST transport, atomic Redis consumer, HMAC key resolver,
 * and existing distributed rate-limit policy.
 *
 * All credentials and network dependencies are injected. This factory does
 * not read environment variables, create routes, or enable production usage.
 */
function createUpstashDistributedRateLimiter({
  url,
  token,
  secret,
  fetch: fetchImpl,
  limits
} = {}) {
  const evaluate = createUpstashRestEval({ url, token, fetch: fetchImpl });
  const consume = createRedisFixedWindowConsumer({ eval: evaluate });
  const keyForRequest = createHmacRateLimitKeyResolver({ secret });

  return createDistributedRateLimiter({
    consume,
    keyForRequest,
    ...(limits === undefined ? {} : { limits })
  });
}

module.exports = { createUpstashDistributedRateLimiter };
