"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  POLICIES,
  getPermissionPolicy,
  checkPermissionPreconditions
} = require("./permission-registry");

test("registers only the five existing module sources and their known read operations", () => {
  assert.deepEqual(Object.keys(POLICIES).sort(), ["akademik", "humas", "kesiswaan", "sarpras", "tu"]);
  assert.deepEqual(Object.keys(POLICIES.akademik), ["announcements"]);
  assert.deepEqual(Object.keys(POLICIES.kesiswaan).sort(), ["dashboard", "eksekutif", "ringkasan", "walikelas"]);
  assert.deepEqual(Object.keys(POLICIES.sarpras), ["public-summary"]);
  assert.deepEqual(Object.keys(POLICIES.tu), ["units"]);
  assert.deepEqual(Object.keys(POLICIES.humas), ["dashboard"]);
});

test("reuses the exact Kesiswaan source adapter role policy", () => {
  assert.deepEqual(POLICIES.kesiswaan.walikelas.allowedRoles, ["komisi", "kesiswaan", "walikelas"]);
  assert.deepEqual(POLICIES.kesiswaan.ringkasan.allowedRoles, ["komisi"]);
  assert.equal(POLICIES.kesiswaan.walikelas.scope, "class_data");
});

test("reuses the exact TU and HUMAS source adapter role lists", () => {
  assert.deepEqual(POLICIES.tu.units.allowedRoles, [
    "principal", "head_tu", "fo_coordinator", "fo_receptionist", "unit_officer", "tu_operator"
  ]);
  assert.deepEqual(POLICIES.humas.dashboard.allowedRoles, [
    "staff_humas", "vice_principal_humas", "principal"
  ]);
});

test("requires verified identity for authenticated module policies", () => {
  assert.throws(() => checkPermissionPreconditions({
    source: "humas", operation: "dashboard", identityVerified: false, sourceRoles: ["staff_humas"]
  }), { code: "verified_identity_required", status: 401 });
  assert.deepEqual(checkPermissionPreconditions({
    source: "humas", operation: "dashboard", identityVerified: true, sourceRoles: ["staff_humas"]
  }), {
    allowed: true,
    source: "humas",
    operation: "dashboard",
    scope: "humas_dashboard_aggregate",
    finalAuthorization: "source_module"
  });
});

test("keeps public direct-source policies outside per-person identity checks", () => {
  assert.deepEqual(checkPermissionPreconditions({
    source: "akademik", operation: "announcements"
  }), {
    allowed: true,
    source: "akademik",
    operation: "announcements",
    scope: "published_announcements",
    finalAuthorization: "source_endpoint"
  });
  assert.equal(getPermissionPolicy({
    source: "sarpras", operation: "public-summary"
  }).identityMode, "public_direct_source");
});

test("rejects roles not authorized by the source-owned policy", () => {
  assert.throws(() => checkPermissionPreconditions({
    source: "tu", operation: "units", identityVerified: true, sourceRoles: ["guru"]
  }), { code: "source_role_not_allowed", status: 403 });
  assert.throws(() => checkPermissionPreconditions({
    source: "humas", operation: "dashboard", identityVerified: true, sourceRoles: ["walikelas"]
  }), { code: "source_role_not_allowed", status: 403 });
});

test("does not infer or grant generic guru and wali kelas permissions", () => {
  assert.equal(POLICIES.kesiswaan.walikelas.allowedRoles.includes("guru"), false);
  assert.equal(POLICIES.kesiswaan.walikelas.allowedRoles.includes("walikelas"), true);
  assert.equal(POLICIES.tu.units.allowedRoles.includes("guru"), false);
  assert.equal(POLICIES.humas.dashboard.allowedRoles.includes("walikelas"), false);
});

test("class and unit scoping remain owned by the source module", () => {
  const result = checkPermissionPreconditions({
    source: "kesiswaan", operation: "walikelas", identityVerified: true, sourceRoles: ["walikelas"]
  });
  assert.equal(result.scope, "class_data");
  assert.equal(result.finalAuthorization, "source_module");
  assert.equal(Object.hasOwn(result, "classes"), false);
});

test("rejects unknown sources and unregistered operations", () => {
  assert.throws(() => getPermissionPolicy({ source: "unknown", operation: "dashboard" }), {
    code: "invalid_source", status: 400
  });
  assert.throws(() => getPermissionPolicy({ source: "tu", operation: "delete" }), {
    code: "permission_operation_not_registered", status: 403
  });
});

test("policy records are immutable", () => {
  const policy = getPermissionPolicy({ source: "humas", operation: "dashboard" });
  assert.equal(Object.isFrozen(policy), true);
  assert.equal(Object.isFrozen(policy.allowedRoles), true);
});
