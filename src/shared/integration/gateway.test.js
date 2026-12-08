"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createIntegrationGateway } = require("./gateway");

const userId = "9c859d0b-c7bd-4f49-9a44-6f19c6a4e9ad";
const verifierId = "4b859d0b-c7bd-4f49-9a44-6f19c6a4e9ad";
const linkId = "8b859d0b-c7bd-4f49-9a44-6f19c6a4e9ad";
const externalLink = {
  id: linkId,
  source_system: "kesiswaan",
  external_subject: "staff:rk-001",
  auth_user_id: userId,
  link_status: "verified",
  verified_by: verifierId,
  verified_at: "2026-12-01T08:00:00.000Z"
};

function setup(overrides = {}) {
  const auditRows = [];
  const calls = [];
  const dependencies = {
    authenticate: async () => ({ authenticated: true, userId }),
    loadAuthorizationContext: async ({ source }) => ({
      sourceEnabled: true,
      externalSubject: "staff:rk-001",
      links: [externalLink],
      sourceAccount: { aktif: true, username: "staff:rk-001", kelas: ["X-1"] },
      roles: ["walikelas"],
      sourceRoles: source === "tu" ? ["unit_officer"] : ["staff_humas"]
    }),
    executeRead: async ({ source, operation, plan }) => {
      calls.push({ source, operation, plan });
      return { data: { safe: true }, recordsSeen: 1 };
    },
    sanitizers: Object.fromEntries(["kesiswaan", "tu", "humas"].map(
      source => [source, async data => ({ safe: data.safe === true })]
    )),
    audit: async metadata => { auditRows.push(metadata); },
    rateLimit: async () => ({ allowed: true, retryAfterSeconds: 60 }),
    ...overrides
  };
  return { gateway: createIntegrationGateway(dependencies), auditRows, calls };
}

test("routes a permitted HUMAS read through authenticated identity and source roles", async () => {
  const { gateway, auditRows, calls } = setup();
  const result = await gateway.handle({ method: "POST", body: { source: "humas", operation: "dashboard" } });
  assert.equal(result.status, 200);
  assert.deepEqual(result.body.data, { safe: true });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].plan.readOnly, true);
  assert.equal(auditRows.length, 1);
  assert.equal(auditRows[0].status, "succeeded");
  assert.equal(Object.hasOwn(auditRows[0], "subject"), false);
});

test("rate limits before authentication and fails closed on store errors", async () => {
  let authCalls=0;
  const limited=setup({rateLimit:async()=>({allowed:false,retryAfterSeconds:23}),authenticate:async()=>{authCalls++;return {authenticated:true,userId};}});
  const result=await limited.gateway.handle({method:"POST",body:{source:"humas",operation:"dashboard"}});
  assert.equal(result.status,429);assert.equal(result.body.retryAfterSeconds,23);assert.equal(authCalls,0);
  const unavailable=setup({rateLimit:async()=>{throw Object.assign(new Error("private"),{code:"rate_limit_store_unavailable"});}});
  assert.equal((await unavailable.gateway.handle({method:"POST",body:{source:"humas",operation:"dashboard"}})).status,503);
});

test("rejects non-POST and unknown request fields", async () => {
  const { gateway, calls } = setup();
  assert.equal((await gateway.handle({ method: "GET", body: {} })).status, 405);
  assert.equal((await gateway.handle({ method: "POST", body: { source: "humas", operation: "dashboard", role: "principal" } })).body.error, "unexpected_request_field");
  assert.equal(calls.length, 0);
});

test("fails closed when authentication is absent", async () => {
  const { gateway, calls } = setup({ authenticate: async () => null });
  const result = await gateway.handle({ method: "POST", body: { source: "humas", operation: "dashboard" } });
  assert.equal(result.status, 401);
  assert.equal(result.body.error, "unauthenticated");
  assert.equal(calls.length, 0);
});

test("fails closed when a source is disabled", async () => {
  const { gateway, calls } = setup({ loadAuthorizationContext: async () => ({ sourceEnabled: false }) });
  const result = await gateway.handle({ method: "POST", body: { source: "humas", operation: "dashboard" } });
  assert.equal(result.status, 503);
  assert.equal(result.body.error, "source_disabled");
  assert.equal(calls.length, 0);
});

test("rejects public direct-source operations outside the authenticated gateway", async () => {
  const { gateway, calls } = setup();
  for (const [source, operation] of [["akademik", "announcements"], ["sarpras", "public-summary"]]) {
    const result = await gateway.handle({ method: "POST", body: { source, operation } });
    assert.equal(result.status, 400);
    assert.equal(result.body.error, "invalid_source");
  }
  assert.equal(calls.length, 0);
});

test("rejects unsupported operations before invoking source adapters", async () => {
  const { gateway, calls } = setup();
  const result = await gateway.handle({ method: "POST", body: { source: "tu", operation: "delete" } });
  assert.equal(result.status, 403);
  assert.equal(result.body.error, "forbidden");
  assert.equal(calls.length, 0);
});

test("rejects browser-supplied role or filter fields", async () => {
  const { gateway, calls } = setup();
  const result = await gateway.handle({ method: "POST", body: { source: "kesiswaan", operation: "walikelas", roles: ["komisi"], kelas: ["X-2"] } });
  assert.equal(result.body.error, "unexpected_request_field");
  assert.equal(calls.length, 0);
});

test("requires an exact verified external identity for Kesiswaan", async () => {
  const { gateway, calls } = setup({
    loadAuthorizationContext: async () => ({
      sourceEnabled: true, externalSubject: "staff:rk-001", links: [],
      sourceAccount: { aktif: true, username: "staff:rk-001", kelas: ["X-1"] }, roles: ["walikelas"]
    })
  });
  const result = await gateway.handle({ method: "POST", body: { source: "kesiswaan", operation: "walikelas" } });
  assert.equal(result.status, 403);
  assert.equal(result.body.error, "forbidden");
  assert.equal(calls.length, 0);
});

test("sanitizes source data before returning it", async () => {
  const { gateway } = setup({
    executeRead: async () => ({ data: { safe: true, secret: "must-not-leak" }, recordsSeen: 1 }),
    sanitizers: Object.fromEntries(["kesiswaan", "tu", "humas"].map(
      source => [source, async data => ({ safe: data.safe === true })]
    ))
  });
  const result = await gateway.handle({ method: "POST", body: { source: "humas", operation: "dashboard" } });
  assert.deepEqual(result.body.data, { safe: true });
  assert.equal(JSON.stringify(result.body).includes("must-not-leak"), false);
});

test("does not return data when mandatory audit fails", async () => {
  const { gateway } = setup({ audit: async () => { throw new Error("private audit backend detail"); } });
  const result = await gateway.handle({ method: "POST", body: { source: "humas", operation: "dashboard" } });
  assert.equal(result.status, 500);
  assert.equal(result.body.error, "integration_internal_error");
  assert.equal(Object.hasOwn(result.body, "data"), false);
});

test("rejects construction without a sanitizer for every source", () => {
  assert.throws(() => createIntegrationGateway({
    authenticate: async () => ({}),
    loadAuthorizationContext: async () => ({}),
    executeRead: async () => ({}),
    sanitizers: {},
    audit: async () => {},
    rateLimit: async () => ({ allowed: true })
  }), { code: "gateway_sanitizer_missing" });
});
