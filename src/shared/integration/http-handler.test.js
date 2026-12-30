"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createIntegrationHttpHandler } = require("./http-handler");

function makeResponse() {
  return {
    headers: {},
    statusCode: 200,
    body: null,
    setHeader(name, value) { this.headers[name.toLowerCase()] = value; },
    end(value) { this.body = JSON.parse(value); return this; }
  };
}

function makeRequest(overrides = {}) {
  return {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Bearer trusted-token" },
    body: { source: "humas", operation: "dashboard" },
    url: "/api/integration",
    ip: "127.0.0.1",
    ...overrides
  };
}

test("adapts parsed JSON to the gateway and applies private response headers", async () => {
  let captured;
  const handler = createIntegrationHttpHandler({
    gateway: { handle: async input => { captured = input; return { status: 200, body: { ok: true, data: { count: 1 } } }; } }
  });
  const response = makeResponse();
  await handler(makeRequest(), response);

  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.body, { ok: true, data: { count: 1 } });
  assert.equal(captured.body.operation, "dashboard");
  assert.equal(captured.headers.authorization, "Bearer trusted-token");
  assert.equal(response.headers["cache-control"], "private, no-store, max-age=0");
  assert.equal(response.headers.pragma, "no-cache");
  assert.equal(response.headers["x-content-type-options"], "nosniff");
  assert.equal(response.headers.vary, "Authorization, Cookie");
});

test("uses the configured trusted IP resolver instead of request.ip", async () => {
  let captured;
  let receivedRequest;
  const request = makeRequest({ ip: "198.51.100.99", headers: {
    "content-type": "application/json",
    "x-forwarded-for": "198.51.100.100"
  } });
  const handler = createIntegrationHttpHandler({
    gateway: { handle: async input => { captured = input; return { status: 200, body: { ok: true } }; } },
    resolveTrustedIp: async input => { receivedRequest = input; return "203.0.113.10"; }
  });
  await handler(request, makeResponse());
  assert.equal(receivedRequest, request);
  assert.equal(captured.ip, "203.0.113.10");
});

test("does not fall back to request.ip or forwarding headers when trusted IP resolution fails", async () => {
  let captured;
  const handler = createIntegrationHttpHandler({
    gateway: { handle: async input => { captured = input; return { status: 200, body: { ok: true } }; } },
    resolveTrustedIp: async () => undefined
  });
  await handler(makeRequest({ ip: "198.51.100.99", headers: {
    "content-type": "application/json",
    "x-forwarded-for": "198.51.100.100"
  } }), makeResponse());
  assert.equal(captured.ip, undefined);
});

test("continues to fail closed when trusted IP resolver throws", async () => {
  let captured;
  const handler = createIntegrationHttpHandler({
    gateway: { handle: async input => { captured = input; return { status: 200, body: { ok: true } }; } },
    resolveTrustedIp: async () => { throw new Error("private platform detail"); }
  });
  await handler(makeRequest(), makeResponse());
  assert.equal(captured.ip, undefined);
});

test("parses bounded JSON text and rejects malformed JSON", async () => {
  const calls = [];
  const handler = createIntegrationHttpHandler({
    gateway: { handle: async input => { calls.push(input); return { status: 200, body: { ok: true } }; } }
  });
  const good = makeResponse();
  await handler(makeRequest({ body: '{"source":"humas","operation":"dashboard"}' }), good);
  assert.equal(good.statusCode, 200);

  const bad = makeResponse();
  await handler(makeRequest({ body: '{"source":' }), bad);
  assert.equal(bad.statusCode, 400);
  assert.deepEqual(bad.body, { ok: false, error: "invalid_request" });
  assert.equal(calls.length, 1);
});

test("rejects non-POST and non-JSON requests before gateway execution", async () => {
  let calls = 0;
  const handler = createIntegrationHttpHandler({ gateway: { handle: async () => { calls++; return { status: 200, body: {} }; } } });
  const method = makeResponse();
  await handler(makeRequest({ method: "GET" }), method);
  assert.equal(method.statusCode, 405);

  const type = makeResponse();
  await handler(makeRequest({ headers: { "content-type": "text/plain" } }), type);
  assert.equal(type.statusCode, 415);
  assert.equal(calls, 0);
});

test("enforces declared and actual payload limits", async () => {
  const handler = createIntegrationHttpHandler({
    gateway: { handle: async () => ({ status: 200, body: { ok: true } }) },
    maxBodyBytes: 1024
  });
  const declared = makeResponse();
  await handler(makeRequest({ headers: { "content-type": "application/json", "content-length": "2048" } }), declared);
  assert.equal(declared.statusCode, 413);
  assert.deepEqual(declared.body, { ok: false, error: "payload_too_large" });

  const actual = makeResponse();
  await handler(makeRequest({ body: { source: "humas", operation: "dashboard", padding: "x".repeat(1100) } }), actual);
  assert.equal(actual.statusCode, 413);
});

test("rejects array and absent request bodies", async () => {
  const handler = createIntegrationHttpHandler({ gateway: { handle: async () => ({ status: 200, body: {} }) } });
  for (const body of [[], undefined, null]) {
    const response = makeResponse();
    await handler(makeRequest({ body }), response);
    assert.equal(response.statusCode, 400);
  }
});

test("fails safely when the gateway throws or returns an invalid envelope", async () => {
  const throwing = createIntegrationHttpHandler({ gateway: { handle: async () => { throw new Error("private detail"); } } });
  const failed = makeResponse();
  await throwing(makeRequest(), failed);
  assert.equal(failed.statusCode, 500);
  assert.deepEqual(failed.body, { ok: false, error: "integration_internal_error" });

  const invalid = createIntegrationHttpHandler({ gateway: { handle: async () => null } });
  const badEnvelope = makeResponse();
  await invalid(makeRequest(), badEnvelope);
  assert.equal(badEnvelope.statusCode, 502);
  assert.deepEqual(badEnvelope.body, { ok: false, error: "integration_response_invalid" });
});

test("validates adapter dependencies and body limit", () => {
  assert.throws(() => createIntegrationHttpHandler({}), { code: "http_gateway_required" });
  assert.throws(() => createIntegrationHttpHandler({ gateway: { handle() {} }, maxBodyBytes: 10 }), { code: "http_body_limit_invalid" });
  assert.throws(() => createIntegrationHttpHandler({
    gateway: { handle() {} }, resolveTrustedIp: "x"
  }), { code: "http_trusted_ip_resolver_invalid" });
});
