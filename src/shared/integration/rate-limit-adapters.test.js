"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createHmacRateLimitKeyResolver } = require("./hmac-rate-limit-key");
const { FIXED_WINDOW_SCRIPT, createRedisFixedWindowConsumer } = require("./redis-fixed-window-consumer");

const secret = "0123456789abcdef0123456789abcdef";

test("HMAC resolver requires a sufficiently strong injected secret", () => {
  assert.throws(() => createHmacRateLimitKeyResolver({ secret: "short" }), {
    code: "rate_limit_secret_invalid"
  });
});

test("HMAC resolver uses platform IP and never trusts forwarding headers", async () => {
  const resolve = createHmacRateLimitKeyResolver({ secret });
  const first = await resolve({
    request: { ip: "203.0.113.10", headers: { "x-forwarded-for": "198.51.100.99" } },
    source: "humas",
    operation: "dashboard"
  });
  const same = await resolve({
    request: { ip: "203.0.113.10", headers: { "x-forwarded-for": "192.0.2.44" } },
    source: "humas",
    operation: "dashboard"
  });
  const otherIp = await resolve({
    request: { ip: "203.0.113.11" },
    source: "humas",
    operation: "dashboard"
  });

  assert.equal(first, same);
  assert.notEqual(first, otherIp);
  assert.match(first, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(first.includes("203.0.113.10"), false);
});

test("HMAC resolver fails closed without a valid platform IP", async () => {
  const resolve = createHmacRateLimitKeyResolver({ secret });
  await assert.rejects(resolve({
    request: { headers: { "x-forwarded-for": "203.0.113.10" } },
    source: "humas",
    operation: "dashboard"
  }), { code: "rate_limit_client_ip_unavailable" });
});

test("Redis consumer uses one atomic Lua fixed-window operation", async () => {
  let captured;
  const consume = createRedisFixedWindowConsumer({
    eval: async (...args) => {
      captured = args;
      return [0, 17];
    }
  });
  const result = await consume({
    key: "pintuku:integration:humas:ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-",
    limit: 60,
    windowSeconds: 60
  });

  assert.equal(result.allowed, false);
  assert.equal(result.retryAfterSeconds, 17);
  assert.equal(captured[0], FIXED_WINDOW_SCRIPT);
  assert.deepEqual(captured[1], ["pintuku:integration:humas:ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-"]);
  assert.deepEqual(captured[2], ["60", "60"]);
  assert.match(FIXED_WINDOW_SCRIPT, /INCR/);
  assert.match(FIXED_WINDOW_SCRIPT, /EXPIRE/);
  assert.match(FIXED_WINDOW_SCRIPT, /current <= tonumber\(ARGV\[2\]\)/);
});

test("Redis consumer clamps TTL and rejects invalid keys or malformed results", async () => {
  const consume = createRedisFixedWindowConsumer({ eval: async () => [1, 999] });
  const result = await consume({
    key: "pintuku:integration:tu:ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-",
    limit: 10,
    windowSeconds: 30
  });
  assert.deepEqual(result, { allowed: true, retryAfterSeconds: 30 });

  await assert.rejects(consume({
    key: "pintuku:integration:tu:raw-user-id",
    limit: 10,
    windowSeconds: 30
  }), { code: "rate_limit_store_input_invalid" });

  const malformed = createRedisFixedWindowConsumer({ eval: async () => ["yes", -1] });
  await assert.rejects(malformed({
    key: "pintuku:integration:tu:ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-",
    limit: 10,
    windowSeconds: 30
  }), { code: "rate_limit_store_response_invalid" });
});

test("Redis consumer normalizes backend failures without leaking details", async () => {
  const consume = createRedisFixedWindowConsumer({
    eval: async () => { throw new Error("private Redis URL and token"); }
  });
  await assert.rejects(consume({
    key: "pintuku:integration:kesiswaan:ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-",
    limit: 60,
    windowSeconds: 60
  }), error => error.code === "rate_limit_store_unavailable" &&
    !error.message.includes("private Redis URL"));
});
