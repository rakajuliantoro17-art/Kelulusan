"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { createDistributedRateLimiter } = require("./rate-limiter");

const DIGEST = "0123456789abcdef0123456789abcdef0123456789abcdef";

test("uses shared atomic store and trusted opaque key resolver", async () => {
  let call;
  const limit = createDistributedRateLimiter({
    keyForRequest: async () => DIGEST,
    consume: async value => { call = value; return { allowed: true }; },
    limits: { humas: { limit: 20, windowSeconds: 30 } }
  });
  assert.deepEqual(await limit({ source: "humas", operation: "dashboard", request: {} }),
    { allowed: true, retryAfterSeconds: 30 });
  assert.deepEqual(call, {
    key: "pintuku:integration:humas:" + DIGEST,
    limit: 20,
    windowSeconds: 30
  });
});

test("rejects raw, short, and missing trusted key digests", async () => {
  for (const digest of ["192.0.2.1", "trusted-ip-hash", "", null]) {
    const limit = createDistributedRateLimiter({
      keyForRequest: async () => digest,
      consume: async () => ({ allowed: true })
    });
    await assert.rejects(limit({ source: "tu", operation: "units" }),
      { code: "rate_limit_key_unavailable" });
  }
});

test("fails closed when key resolver or shared store throws or returns invalid data", async () => {
  const keyFailure = createDistributedRateLimiter({
    keyForRequest: async () => { throw new Error("private resolver detail"); },
    consume: async () => ({ allowed: true })
  });
  await assert.rejects(keyFailure({ source: "tu", operation: "units" }),
    { code: "rate_limit_key_unavailable" });

  for (const consume of [
    async () => { throw new Error("private store detail"); },
    async () => null,
    async () => ({ allowed: "yes" })
  ]) {
    const limit = createDistributedRateLimiter({ keyForRequest: async () => DIGEST, consume });
    await assert.rejects(limit({ source: "tu", operation: "units" }),
      { code: "rate_limit_store_unavailable" });
  }
});

test("rejects invalid source-operation scope before invoking dependencies", async () => {
  let called = false;
  const limit = createDistributedRateLimiter({
    keyForRequest: async () => { called = true; return DIGEST; },
    consume: async () => ({ allowed: true })
  });
  await assert.rejects(limit({ source: "unknown", operation: "dashboard" }),
    { code: "rate_limit_scope_invalid" });
  await assert.rejects(limit({ source: "tu", operation: "dashboard" }),
    { code: "rate_limit_scope_invalid" });
  assert.equal(called, false);
});

test("rejects invalid policies and missing dependencies", async () => {
  assert.throws(() => createDistributedRateLimiter({}),
    { code: "rate_limiter_dependencies_required" });
  assert.throws(() => createDistributedRateLimiter({
    keyForRequest: async () => DIGEST, consume: async () => ({ allowed: true }),
    limits: { tu: { limit: 0, windowSeconds: 2 } }
  }), { code: "rate_limit_policy_invalid" });
  assert.throws(() => createDistributedRateLimiter({
    keyForRequest: async () => DIGEST, consume: async () => ({ allowed: true }),
    limits: { admin: { limit: 2, windowSeconds: 2 } }
  }), { code: "rate_limit_policy_invalid" });
  assert.throws(() => createDistributedRateLimiter({
    keyForRequest: async () => DIGEST, consume: async () => ({ allowed: true }),
    limits: { tu: { limit: 2, windowSeconds: 2, bypass: true } }
  }), { code: "rate_limit_policy_invalid" });
});

test("clamps retry-after to the active window", async () => {
  const limit = createDistributedRateLimiter({
    keyForRequest: async () => DIGEST,
    consume: async () => ({ allowed: false, retryAfterSeconds: 999 }),
    limits: { tu: { limit: 5, windowSeconds: 20 } }
  });
  assert.deepEqual(await limit({ source: "tu", operation: "units" }),
    { allowed: false, retryAfterSeconds: 20 });
});
