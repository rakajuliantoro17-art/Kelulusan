"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createPortalReadModel } = require("./portal-read-model");

function request(overrides = {}) {
  return { method: "GET", headers: { authorization: "Bearer trusted-test-token" }, url: "/api/portal/summary", ...overrides };
}

test("aggregates only server-authorized reads and preserves per-module results", async () => {
  const calls = [];
  const model = createPortalReadModel({
    resolveDashboardReads: async () => [
      { source: "tu", operation: "units" },
      { source: "humas", operation: "dashboard" }
    ],
    gateway: {
      handle: async input => {
        calls.push(input);
        return { status: 200, body: { ok: true, data: { source: input.body.source } } };
      }
    }
  });
  const result = await model.handle(request({ body: { modules: ["all"], role: "principal" } }));
  assert.equal(result.status, 200);
  assert.equal(result.body.partial, false);
  assert.equal(result.body.availableModules, 2);
  assert.deepEqual(Object.keys(result.body.modules).sort(), ["humas", "tu"]);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].body.correlationId, calls[1].body.correlationId);
  assert.equal(Object.hasOwn(calls[0].body, "role"), false);
  assert.equal(calls[0].headers.authorization, "Bearer trusted-test-token");
});

test("returns partial data when one authorized source is unavailable", async () => {
  const model = createPortalReadModel({
    resolveDashboardReads: async () => [
      { source: "tu", operation: "units" },
      { source: "humas", operation: "dashboard" }
    ],
    gateway: {
      handle: async input => input.body.source === "tu"
        ? { status: 200, body: { ok: true, data: [{ nama: "Unit" }] } }
        : { status: 503, body: { ok: false, error: "source_unavailable" } }
    }
  });
  const result = await model.handle(request());
  assert.equal(result.status, 200);
  assert.equal(result.body.partial, true);
  assert.equal(result.body.modules.tu.status, "available");
  assert.equal(result.body.modules.humas.status, "unavailable");
});

test("does not let the browser select module reads", async () => {
  let resolved = false;
  const model = createPortalReadModel({
    resolveDashboardReads: async () => { resolved = true; return []; },
    gateway: { handle: async () => { throw new Error("must not run"); } }
  });
  const result = await model.handle(request({ query: { modules: "humas,tu" }, body: { modules: ["humas", "tu"] } }));
  assert.equal(result.status, 403);
  assert.equal(resolved, true);
});

test("rejects malformed, duplicate, and browser-extended authorization policies", async () => {
  const gateway = { handle: async () => ({ status: 200, body: { ok: true, data: {} } }) };
  for (const policy of [
    [{ source: "humas", operation: "dashboard" }, { source: "humas", operation: "dashboard" }],
    [{ source: "tu", operation: "delete" }],
    [{ source: "tu", operation: "units", role: "principal" }],
    [{ source: "unknown", operation: "dashboard" }],
    [{ source: "akademik", operation: "announcements" }],
    [{ source: "sarpras", operation: "public-summary" }]
  ]) {
    const model = createPortalReadModel({ gateway, resolveDashboardReads: async () => policy });
    const result = await model.handle(request());
    assert.equal(result.status, 503);
    assert.equal(result.body.error, "authorization_policy_invalid");
  }
});

test("fails closed when authorization resolver is unavailable or returns no policy", async () => {
  const failed = createPortalReadModel({
    gateway: { handle: async () => ({ status: 200, body: { ok: true, data: {} } }) },
    resolveDashboardReads: async () => { throw new Error("private auth store detail"); }
  });
  assert.equal((await failed.handle(request())).body.error, "authorization_unavailable");

  const empty = createPortalReadModel({
    gateway: { handle: async () => ({ status: 200, body: { ok: true, data: {} } }) },
    resolveDashboardReads: async () => []
  });
  assert.equal((await empty.handle(request())).body.error, "no_module_access");
});

test("returns 503 when every authorized module fails", async () => {
  const model = createPortalReadModel({
    resolveDashboardReads: async () => [{ source: "tu", operation: "units" }],
    gateway: { handle: async () => ({ status: 503, body: { ok: false, error: "source_unavailable" } }) }
  });
  const result = await model.handle(request());
  assert.equal(result.status, 503);
  assert.equal(result.body.ok, false);
  assert.equal(result.body.modules.tu.status, "unavailable");
});

test("rejects non-GET requests", async () => {
  const model = createPortalReadModel({
    resolveDashboardReads: async () => [],
    gateway: { handle: async () => ({}) }
  });
  assert.equal((await model.handle(request({ method: "POST" }))).status, 405);
});
