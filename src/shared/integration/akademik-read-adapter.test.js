"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { PUBLIC_FIELDS, createAkademikReadPlan } = require("./akademik-read-adapter");

const identity = {
  subject: "9c859d0b-c7bd-4f49-9a44-6f19c6a4e9ad",
  authProvider: "supabase"
};

function plan(overrides = {}) {
  return createAkademikReadPlan({
    method: "GET",
    operation: "announcements",
    identity,
    ...overrides
  });
}

test("allows only published Akademik announcements for an authenticated portal principal", () => {
  const result = plan();
  assert.equal(result.source, "akademik");
  assert.equal(result.scope.type, "published_announcements");
  assert.deepEqual(result.fields, ["judul", "isi", "tanggal", "prioritas"]);
  assert.equal(result.readOnly, true);
  assert.equal(result.cacheControl, "no-store");
  assert.equal(result.actor.subject, identity.subject);
});

test("rejects non-GET methods", () => {
  assert.throws(() => plan({ method: "POST" }), { code: "read_only_method_required" });
  assert.throws(() => plan({ method: "PATCH" }), { code: "read_only_method_required" });
});

test("rejects missing, malformed, or non-Supabase identity", () => {
  assert.throws(() => plan({ identity: null }), { code: "authenticated_portal_identity_required" });
  assert.throws(() => plan({ identity: { ...identity, subject: "not-a-uuid" } }), { code: "authenticated_portal_identity_required" });
  assert.throws(() => plan({ identity: { ...identity, authProvider: "hmac" } }), { code: "authenticated_portal_identity_required" });
});

test("rejects all other Akademik operations, including student and attendance data", () => {
  for (const operation of ["nilai", "kelulusan", "kenaikan", "kelas-summary", "absensi-rekap", "stats"]) {
    assert.throws(() => plan({ operation }), { code: "akademik_operation_not_allowed" });
  }
});

test("field allowlist is immutable", () => {
  assert.equal(Object.isFrozen(PUBLIC_FIELDS), true);
  assert.throws(() => PUBLIC_FIELDS.push("nis"));
});
