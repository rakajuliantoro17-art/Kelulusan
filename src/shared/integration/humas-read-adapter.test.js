"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  READ_ROLES, SUMMARY_FIELDS, createHumasReadPlan, sanitizeHumasDashboard
} = require("./humas-read-adapter");

const identity = { subject: "9c859d0b-c7bd-4f49-9a44-6f19c6a4e9ad", authProvider: "supabase" };
const dashboard = {
  total_partners: 12, active_partners: 9, total_agreements: 18,
  in_process: 4, active_agreements: 11, expiring_soon: 2
};
function plan(overrides = {}) {
  return createHumasReadPlan({ method: "GET", operation: "dashboard", identity, sourceRoles: ["staff_humas"], ...overrides });
}

test("allows only aggregate HUMAS dashboard for an authenticated read-role principal", () => {
  const result = plan();
  assert.equal(result.source, "humas");
  assert.equal(result.scope.type, "humas_dashboard_aggregate");
  assert.deepEqual(result.fields, SUMMARY_FIELDS);
  assert.deepEqual(result.sourceRoles, ["staff_humas"]);
  assert.equal(result.readOnly, true);
  assert.equal(result.cacheControl, "no-store");
});

test("accepts only active HUMAS read roles", () => {
  for (const role of ["system_operator", "alumni", "teacher", "unknown"]) {
    assert.throws(() => plan({ sourceRoles: [role] }), { code: "humas_read_role_required" });
  }
  assert.deepEqual(READ_ROLES, ["staff_humas", "vice_principal_humas", "principal"]);
});

test("rejects writes and private HUMAS operations", () => {
  assert.throws(() => plan({ method: "POST" }), { code: "read_only_method_required" });
  for (const operation of ["workspace", "partners", "agreements", "permits", "permit-workspace", "protocol", "alumni-analytics"]) {
    assert.throws(() => plan({ operation }), { code: "humas_operation_not_allowed" });
  }
});

test("requires validated Supabase identity", () => {
  assert.throws(() => plan({ identity: null }), { code: "authenticated_portal_identity_required" });
  assert.throws(() => plan({ identity: { ...identity, subject: "bad" } }), { code: "authenticated_portal_identity_required" });
  assert.throws(() => plan({ identity: { ...identity, authProvider: "hmac" } }), { code: "authenticated_portal_identity_required" });
});

test("projects documented dashboard fields and discards unknown data", () => {
  const result = sanitizeHumasDashboard({
    ...dashboard, partner_contacts: [{ email: "private@example.test" }],
    raw_agreements: [{ title: "Confidential" }], internal: true
  });
  assert.deepEqual(result, dashboard);
  assert.deepEqual(Object.keys(result), SUMMARY_FIELDS);
  assert.equal("partner_contacts" in result, false);
  assert.equal("raw_agreements" in result, false);
  assert.equal(Object.isFrozen(result), true);
});

test("rejects malformed, negative, fractional, or incomplete dashboard data", () => {
  assert.throws(() => sanitizeHumasDashboard(null), { code: "humas_dashboard_invalid" });
  assert.throws(() => sanitizeHumasDashboard({ ...dashboard, active_partners: -1 }), { code: "humas_dashboard_invalid" });
  assert.throws(() => sanitizeHumasDashboard({ ...dashboard, total_partners: 1.5 }), { code: "humas_dashboard_invalid" });
  const incomplete = { ...dashboard }; delete incomplete.expiring_soon;
  assert.throws(() => sanitizeHumasDashboard(incomplete), { code: "humas_dashboard_invalid" });
});
