"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createIntegrationRuntime } = require("./runtime-composition");
const { sanitizeTuUnits } = require("./tu-read-adapter");
const { sanitizeKesiswaanRead } = require("./kesiswaan-read-sanitizer");
const { sanitizeHumasDashboard } = require("./humas-read-adapter");

const USER_ID = "9c859d0b-c7bd-4f49-9a44-6f19c6a4e9ad";
const UNIT_ID = "8b859d0b-c7bd-4f49-9a44-6f19c6a4e9ad";

function base(overrides = {}) {
  return {
    authenticate: async () => ({ authenticated: true, userId: USER_ID }),
    loadAuthorizationContext: async () => ({
      sourceEnabled: true,
      sourceRoles: ["principal"]
    }),
    handlers: {
      tu: async ({ plan, signal }) => {
        assert.equal(plan.source, "tu");
        assert.equal(plan.operation, "units");
        assert.equal(plan.method, "GET");
        assert.equal(plan.readOnly, true);
        assert.equal(signal.aborted, false);
        return {
          data: [{
            id: UNIT_ID,
            unit_code: "TU-01",
            unit_name: "Tata Usaha",
            unit_type: "administrative",
            parent_unit_id: null,
            sort_order: 1
          }],
          recordsSeen: 1
        };
      }
    },
    sanitizers: {
      kesiswaan: sanitizeKesiswaanRead,
      tu: sanitizeTuUnits,
      humas: sanitizeHumasDashboard
    },
    rateLimit: async () => ({ allowed: true, retryAfterSeconds: 60 }),
    audit: async metadata => {
      assert.equal(metadata.source, "tu");
      assert.equal(metadata.status, "succeeded");
    },
    resolveDashboardReads: async () => [{ source: "tu", operation: "units" }],
    timeoutMs: 1000,
    ...overrides
  };
}

test("composes Gateway, explicit source execution, and Portal Read Model", async () => {
  const runtime = createIntegrationRuntime(base());
  const result = await runtime.portalReadModel.handle({
    method: "GET",
    headers: { authorization: "Bearer server-validated-by-injected-authenticator" },
    url: "/api/portal/summary"
  });

  assert.equal(result.status, 200);
  assert.equal(result.body.ok, true);
  assert.equal(result.body.partial, false);
  assert.equal(result.body.modules.tu.status, "available");
  assert.deepEqual(result.body.modules.tu.data, [{
    id: UNIT_ID,
    unit_code: "TU-01",
    unit_name: "Tata Usaha",
    unit_type: "administrative",
    parent_unit_id: null,
    sort_order: 1
  }]);
  assert.equal(Object.isFrozen(runtime), true);
});

test("requires all server-side composition dependencies", () => {
  assert.throws(() => createIntegrationRuntime({}), {
    code: "runtime_dependencies_incomplete"
  });
  assert.throws(() => createIntegrationRuntime(base({ handlers: null })), {
    code: "runtime_source_handlers_required"
  });
  assert.throws(() => createIntegrationRuntime(base({ sanitizers: null })), {
    code: "runtime_sanitizers_required"
  });
});

test("keeps unregistered sources fail-closed instead of inventing a handler", async () => {
  const runtime = createIntegrationRuntime(base({ handlers: {} }));
  const result = await runtime.gateway.handle({
    method: "POST",
    body: { source: "tu", operation: "units" }
  });

  assert.equal(result.status, 503);
  assert.equal(result.body.error, "source_unavailable");
});

test("does not return data when the injected audit writer fails", async () => {
  const runtime = createIntegrationRuntime(base({
    audit: async () => { throw new Error("private audit storage detail"); }
  }));
  const result = await runtime.gateway.handle({
    method: "POST",
    body: { source: "tu", operation: "units" }
  });

  assert.equal(result.status, 500);
  assert.equal(result.body.error, "integration_internal_error");
  assert.equal(Object.hasOwn(result.body, "data"), false);
});
