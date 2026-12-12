"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createIntegrationHttpRuntime } = require("./http-runtime");
const { sanitizeTuUnits } = require("./tu-read-adapter");
const { sanitizeKesiswaanRead } = require("./kesiswaan-read-sanitizer");
const { sanitizeHumasDashboard } = require("./humas-read-adapter");

const USER = "9c859d0b-c7bd-4f49-9a44-6f19c6a4e9ad";
const UNIT = "8b859d0b-c7bd-4f49-9a44-6f19c6a4e9ad";

function dependencies(overrides = {}) {
  return {
    authenticate: async request => {
      assert.equal(request.headers.authorization, "Bearer valid-test-token");
      return { authenticated: true, userId: USER };
    },
    loadAuthorizationContext: async () => ({
      sourceEnabled: true,
      sourceRoles: ["principal"]
    }),
    handlers: {
      tu: async () => ({
        data: [{
          id: UNIT,
          unit_code: "TU-01",
          unit_name: "Tata Usaha",
          unit_type: "administrative",
          parent_unit_id: null,
          sort_order: 1
        }],
        recordsSeen: 1
      })
    },
    sanitizers: {
      kesiswaan: sanitizeKesiswaanRead,
      tu: sanitizeTuUnits,
      humas: sanitizeHumasDashboard
    },
    audit: async () => {},
    rateLimit: async () => ({ allowed: true }),
    resolveDashboardReads: async () => [{ source: "tu", operation: "units" }],
    ...overrides
  };
}

function response() {
  return {
    headers: {},
    statusCode: 200,
    body: null,
    setHeader(name, value) { this.headers[name.toLowerCase()] = value; },
    end(value) { this.body = JSON.parse(value); return this; }
  };
}

test("composes the private HTTP boundary with the injected Gateway runtime", async () => {
  const runtime = createIntegrationHttpRuntime(dependencies());
  const res = response();
  await runtime.gatewayHttpHandler({
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: "Bearer valid-test-token"
    },
    body: { source: "tu", operation: "units" },
    ip: "127.0.0.1"
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.ok, true);
  assert.equal(res.body.data[0].unit_code, "TU-01");
  assert.equal(res.headers["cache-control"], "private, no-store, max-age=0");
  assert.equal(res.headers["x-content-type-options"], "nosniff");
  assert.equal(typeof runtime.portalReadModel.handle, "function");
});

test("keeps composition fail-closed when a required runtime adapter is absent", () => {
  assert.throws(() => createIntegrationHttpRuntime({}), {
    code: "runtime_dependencies_incomplete"
  });
});

test("does not create a route or activate a source as a side effect", async () => {
  let executions = 0;
  const runtime = createIntegrationHttpRuntime(dependencies({
    handlers: {
      tu: async () => {
        executions += 1;
        return { data: [], recordsSeen: 0 };
      }
    }
  }));
  assert.equal(executions, 0);
  assert.equal(typeof runtime.gatewayHttpHandler, "function");
  assert.equal(executions, 0);
});
