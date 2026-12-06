"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { READ_POLICIES, createKesiswaanReadPlan } = require("./kesiswaan-read-adapter");

const identity = {
  subject: "9c859d0b-c7bd-4f49-9a44-6f19c6a4e9ad",
  authProvider: "supabase",
  sourceSystem: "kesiswaan",
  linkId: "8b859d0b-c7bd-4f49-9a44-6f19c6a4e9ad"
};
const sourceAccount = {
  username: "staff:rk-001",
  aktif: true,
  kelas: ["X-1", "X-2"]
};

function plan(overrides = {}) {
  return createKesiswaanReadPlan({
    method: "GET",
    operation: "walikelas",
    identity,
    externalSubject: "staff:rk-001",
    sourceAccount,
    roles: ["walikelas"],
    ...overrides
  });
}

test("policy allowlist mirrors real Kesiswaan read handlers, not visitor counters", () => {
  assert.deepEqual(Object.keys(READ_POLICIES).sort(), ["dashboard", "eksekutif", "ringkasan", "walikelas"]);
  assert.throws(() => plan({ operation: "stats", roles: ["komisi"] }), { code: "read_operation_not_allowed" });
});

test("creates wali kelas plan scoped only to assigned classes", () => {
  const result = plan();
  assert.equal(result.readOnly, true);
  assert.equal(result.scope.type, "assigned_classes");
  assert.deepEqual(result.scope.classes, ["X-1", "X-2"]);
  assert.equal(result.actor.subject, identity.subject);
});

test("commission and Kesiswaan roles retain all-class access for wali kelas handler", () => {
  for (const role of ["komisi", "kesiswaan"]) {
    const result = plan({ roles: [role], sourceAccount: { ...sourceAccount, kelas: [] } });
    assert.equal(result.scope.type, "all_classes");
    assert.deepEqual(result.scope.classes, []);
  }
});

test("executive endpoint is restricted to executive role only", () => {
  assert.equal(plan({ operation: "eksekutif", roles: ["eksekutif"] }).scope.type, "executive_summary");
  assert.throws(() => plan({ operation: "eksekutif", roles: ["komisi"] }), { code: "kesiswaan_operation_forbidden" });
  assert.throws(() => plan({ operation: "eksekutif", roles: ["kesiswaan"] }), { code: "kesiswaan_operation_forbidden" });
});

test("sensitive ringkasan endpoint is restricted to commission role", () => {
  assert.equal(plan({ operation: "ringkasan", roles: ["komisi"] }).scope.type, "sensitive_case_management");
  assert.throws(() => plan({ operation: "ringkasan", roles: ["kesiswaan"] }), { code: "kesiswaan_operation_forbidden" });
  assert.throws(() => plan({ operation: "ringkasan", roles: ["eksekutif"] }), { code: "kesiswaan_operation_forbidden" });
});

test("public dashboard aggregate remains available to every known source role", () => {
  for (const role of ["komisi", "kesiswaan", "eksekutif", "walikelas"]) {
    assert.equal(plan({ operation: "dashboard", roles: [role] }).scope.type, "public_aggregate");
  }
});

test("rejects every non-GET request", () => {
  assert.throws(() => plan({ method: "POST" }), { code: "read_only_method_required" });
  assert.throws(() => plan({ method: "PATCH" }), { code: "read_only_method_required" });
});

test("rejects missing or foreign identity context", () => {
  assert.throws(() => plan({ identity: null }), { code: "verified_kesiswaan_identity_required" });
  assert.throws(() => plan({ identity: { ...identity, sourceSystem: "akademik" } }), { code: "verified_kesiswaan_identity_required" });
  assert.throws(() => plan({ identity: { ...identity, linkId: null } }), { code: "verified_kesiswaan_identity_required" });
});

test("rejects inactive or mismatched source accounts", () => {
  assert.throws(() => plan({ sourceAccount: { ...sourceAccount, aktif: false } }), { code: "kesiswaan_account_unavailable" });
  assert.throws(() => plan({ externalSubject: "other-user" }), { code: "kesiswaan_account_unavailable" });
});

test("rejects unsupported operations and unrecognized roles", () => {
  assert.throws(() => plan({ operation: "pelanggaran", roles: ["komisi"] }), { code: "read_operation_not_allowed" });
  assert.throws(() => plan({ roles: ["guru"] }), { code: "kesiswaan_operation_forbidden" });
});

test("requires assigned class scope for wali kelas accounts", () => {
  assert.throws(() => plan({ sourceAccount: { ...sourceAccount, kelas: [] } }), { code: "class_scope_missing" });
});
