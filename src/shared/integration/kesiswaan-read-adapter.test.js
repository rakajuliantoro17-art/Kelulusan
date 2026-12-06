"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createKesiswaanReadPlan } = require("./kesiswaan-read-adapter");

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

test("creates read-only wali kelas plan scoped to assigned classes", () => {
  const result = plan();
  assert.equal(result.readOnly, true);
  assert.equal(result.scope.type, "assigned_classes");
  assert.deepEqual(result.scope.classes, ["X-1", "X-2"]);
  assert.equal(result.actor.subject, identity.subject);
});

test("allows executive roles only for aggregate and executive summaries", () => {
  assert.equal(plan({ operation: "stats", roles: ["eksekutif"] }).scope.type, "aggregate");
  assert.equal(plan({ operation: "eksekutif", roles: ["eksekutif"] }).scope.type, "executive_summary");
  assert.throws(() => plan({ operation: "dashboard", roles: ["eksekutif"] }), { code: "kesiswaan_operation_forbidden" });
  assert.throws(() => plan({ operation: "walikelas", roles: ["eksekutif"] }), { code: "kesiswaan_operation_forbidden" });
});

test("allows Kesiswaan staff workspace only to Kesiswaan or commission roles", () => {
  assert.equal(plan({ operation: "dashboard", roles: ["kesiswaan"] }).scope.type, "kesiswaan_workspace");
  assert.equal(plan({ operation: "dashboard", roles: ["komisi"] }).scope.type, "kesiswaan_workspace");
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

test("requires class scope for wali kelas", () => {
  assert.throws(() => plan({ sourceAccount: { ...sourceAccount, kelas: [] } }), { code: "class_scope_missing" });
});

test("does not expand class scope for aggregate operations", () => {
  const result = plan({ operation: "stats", roles: ["kesiswaan"] });
  assert.equal(result.scope.type, "aggregate");
  assert.deepEqual(result.scope.classes, []);
});
