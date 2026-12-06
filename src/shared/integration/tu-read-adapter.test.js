"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { TU_ACCESS_ROLES, UNIT_FIELDS, createTuReadPlan, sanitizeTuUnits } = require("./tu-read-adapter");

const identity = { subject: "9c859d0b-c7bd-4f49-9a44-6f19c6a4e9ad", authProvider: "supabase" };
const unit = {
  id: "a1a1a1a1-1111-4111-8111-111111111111",
  unit_code: "TU-01", unit_name: "Tata Usaha", unit_type: "administrative",
  parent_unit_id: null, sort_order: 1
};
function plan(overrides = {}) {
  return createTuReadPlan({ method: "GET", operation: "units", identity, sourceRoles: ["head_tu"], ...overrides });
}

test("allows only active unit directory for an authenticated TU business principal", () => {
  const result = plan();
  assert.equal(result.source, "tu");
  assert.equal(result.scope.type, "active_unit_directory");
  assert.deepEqual(result.fields, UNIT_FIELDS);
  assert.deepEqual(result.sourceRoles, ["head_tu"]);
  assert.equal(result.readOnly, true);
  assert.equal(result.cacheControl, "no-store");
});

test("requires an explicit active TU business role", () => {
  for (const role of ["teacher", "homeroom_teacher", "system_operator", "unknown"]) {
    assert.throws(() => plan({ sourceRoles: [role] }), { code: "tu_business_role_required" });
  }
  assert.ok(TU_ACCESS_ROLES.includes("principal"));
});

test("rejects non-GET and private TU operations", () => {
  assert.throws(() => plan({ method: "POST" }), { code: "read_only_method_required" });
  for (const operation of ["context", "visits", "notifications", "notification-read", "auth"]) {
    assert.throws(() => plan({ operation }), { code: "tu_operation_not_allowed" });
  }
});

test("requires validated Supabase identity", () => {
  assert.throws(() => plan({ identity: null }), { code: "authenticated_portal_identity_required" });
  assert.throws(() => plan({ identity: { ...identity, subject: "invalid" } }), { code: "authenticated_portal_identity_required" });
  assert.throws(() => plan({ identity: { ...identity, authProvider: "hmac" } }), { code: "authenticated_portal_identity_required" });
});

test("sanitizes unit rows to explicit directory fields", () => {
  const result = sanitizeTuUnits([{ ...unit, internal_notes: "secret", created_by: "user-id" }]);
  assert.deepEqual(result[0], unit);
  assert.equal("internal_notes" in result[0], false);
  assert.equal("created_by" in result[0], false);
  assert.deepEqual(Object.keys(result[0]), UNIT_FIELDS);
});

test("rejects malformed unit directory data", () => {
  assert.throws(() => sanitizeTuUnits({}), { code: "tu_units_invalid" });
  assert.throws(() => sanitizeTuUnits([{ ...unit, id: "bad" }]), { code: "tu_units_invalid" });
  assert.throws(() => sanitizeTuUnits([{ ...unit, sort_order: "bad" }]), { code: "tu_units_invalid" });
});
