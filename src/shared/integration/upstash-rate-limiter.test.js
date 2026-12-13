"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createUpstashDistributedRateLimiter } = require("./upstash-rate-limiter");

const config = {
  url: "https://example.upstash.io",
  token: "test-token",
  secret: "0123456789abcdef0123456789abcdef",
  limits: { humas: { limit: 5, windowSeconds: 30 } }
};

test("Upstash distributed limiter composes HMAC, atomic EVAL, and policy", async () => {
  let captured;
  const rateLimit = createUpstashDistributedRateLimiter({
    ...config,
    fetch: async (url, options) => {
      captured = { url, options };
      return { ok: true, json: async () => ({ result: [1, 27] }) };
    }
  });

  const result = await rateLimit({
    request: { ip: "203.0.113.25", headers: { "x-forwarded-for": "198.51.100.5" } },
    source: "humas",
    operation: "dashboard"
  });

  assert.deepEqual(result, { allowed: true, retryAfterSeconds: 27 });
  const command = JSON.parse(captured.options.body);
  assert.equal(command[0], "EVAL");
  assert.equal(command[2], "1");
  assert.match(command[3], /^pintuku:integration:humas:[A-Za-z0-9_-]{43}$/);
  assert.deepEqual(command.slice(4), ["30", "5"]);
  assert.equal(command[3].includes("203.0.113.25"), false);
});

test("Upstash distributed limiter propagates a denied fixed-window decision", async () => {
  const rateLimit = createUpstashDistributedRateLimiter({
    ...config,
    fetch: async () => ({ ok: true, json: async () => ({ result: [0, 12] }) })
  });
  const result = await rateLimit({
    request: { ip: "203.0.113.26" },
    source: "humas",
    operation: "dashboard"
  });
  assert.deepEqual(result, { allowed: false, retryAfterSeconds: 12 });
});

test("Upstash distributed limiter fails closed when trusted platform IP is absent", async () => {
  let calls = 0;
  const rateLimit = createUpstashDistributedRateLimiter({
    ...config,
    fetch: async () => { calls += 1; return { ok: true, json: async () => ({ result: [1, 30] }) }; }
  });
  await assert.rejects(rateLimit({
    request: { headers: { "x-forwarded-for": "203.0.113.27" } },
    source: "humas",
    operation: "dashboard"
  }), { code: "rate_limit_key_unavailable" });
  assert.equal(calls, 0);
});

test("Upstash distributed limiter normalizes backend failure and rejects invalid scope", async () => {
  const rateLimit = createUpstashDistributedRateLimiter({
    ...config,
    fetch: async () => ({ ok: false })
  });
  await assert.rejects(rateLimit({
    request: { ip: "203.0.113.28" },
    source: "humas",
    operation: "dashboard"
  }), { code: "rate_limit_store_unavailable" });
  await assert.rejects(rateLimit({
    request: { ip: "203.0.113.28" },
    source: "humas",
    operation: "private-export"
  }), { code: "rate_limit_scope_invalid" });
});

test("Upstash distributed limiter requires injected secrets and transport", () => {
  assert.throws(() => createUpstashDistributedRateLimiter({
    ...config, secret: "short", fetch: async () => ({})
  }), { code: "rate_limit_secret_invalid" });
  assert.throws(() => createUpstashDistributedRateLimiter({
    ...config, fetch: undefined
  }), { code: "rate_limit_upstash_fetch_required" });
});
