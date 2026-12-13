"use strict";

function fail(code, status = 503) {
  return Object.assign(new Error(code), { code, status });
}

const OPERATIONS = Object.freeze({
  kesiswaan: new Set(["dashboard", "ringkasan", "eksekutif", "walikelas"]),
  tu: new Set(["units"]),
  humas: new Set(["dashboard"])
});
const OPAQUE_KEY_RE = /^[A-Za-z0-9_-]{32,128}$/;

/**
 * Distributed rate limiter. consume() MUST implement an atomic fixed-window
 * increment/check in a shared store. keyForRequest MUST return a one-way,
 * opaque digest (e.g. HMAC-SHA256) derived from trusted platform metadata.
 * No process-memory fallback or raw IP/session identifier is accepted.
 */
function createDistributedRateLimiter({ consume, keyForRequest, limits = {} } = {}) {
  if (typeof consume !== "function" || typeof keyForRequest !== "function") {
    throw fail("rate_limiter_dependencies_required", 500);
  }
  if (!limits || typeof limits !== "object" || Array.isArray(limits)) {
    throw fail("rate_limit_policy_invalid", 500);
  }
  const defaults = Object.freeze({ limit: 60, windowSeconds: 60 });
  for (const source of Object.keys(limits)) {
    if (!Object.hasOwn(OPERATIONS, source)) throw fail("rate_limit_policy_invalid", 500);
  }

  return async function rateLimit({ request, source, operation } = {}) {
    if (!Object.hasOwn(OPERATIONS, source) || !OPERATIONS[source].has(operation)) {
      throw fail("rate_limit_scope_invalid", 400);
    }

    let digest;
    try {
      digest = await keyForRequest({ request, source, operation });
    } catch (_) {
      throw fail("rate_limit_key_unavailable");
    }
    if (typeof digest !== "string" || !OPAQUE_KEY_RE.test(digest)) {
      throw fail("rate_limit_key_unavailable");
    }

    const policy = Object.hasOwn(limits, source) ? limits[source] : defaults;
    if (!policy || typeof policy !== "object" || Array.isArray(policy) ||
        Object.keys(policy).some(key => !["limit", "windowSeconds"].includes(key))) {
      throw fail("rate_limit_policy_invalid", 500);
    }
    const limit = Number(policy.limit);
    const windowSeconds = Number(policy.windowSeconds);
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 10000 ||
        !Number.isSafeInteger(windowSeconds) || windowSeconds < 1 || windowSeconds > 86400) {
      throw fail("rate_limit_policy_invalid", 500);
    }

    let result;
    try {
      result = await consume({
        key: "pintuku:integration:" + source + ":" + digest,
        limit,
        windowSeconds
      });
    } catch (_) {
      throw fail("rate_limit_store_unavailable");
    }
    if (!result || typeof result.allowed !== "boolean") {
      throw fail("rate_limit_store_unavailable");
    }
    const retryAfterSeconds = Number.isSafeInteger(result.retryAfterSeconds) &&
      result.retryAfterSeconds > 0
      ? Math.min(result.retryAfterSeconds, windowSeconds)
      : windowSeconds;
    return Object.freeze({ allowed: result.allowed, retryAfterSeconds });
  };
}

module.exports = { createDistributedRateLimiter };
