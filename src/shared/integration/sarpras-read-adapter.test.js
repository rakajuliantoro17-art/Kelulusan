"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  PUBLIC_FIELDS,
  createSarprasReadPlan,
  sanitizeSarprasPublicSummary
} = require("./sarpras-read-adapter");

const identity = {
  subject: "9c859d0b-c7bd-4f49-9a44-6f19c6a4e9ad",
  authProvider: "supabase"
};
const summary = {
  aset: 120,
  ruangan: 24,
  baik: 90,
  perluPerbaikan: 20,
  rusakBerat: 5,
  belumDinilai: 5,
  perluPenanganan: 25,
  indeksKesehatan: 75,
  tiketTerbuka: 4,
  updatedAt: "2026-12-06T05:00:00.000Z"
};

function plan(overrides = {}) {
  return createSarprasReadPlan({
    method: "GET",
    operation: "public-summary",
    identity,
    ...overrides
  });
}

test("allows only the published aggregate for an authenticated portal principal", () => {
  const result = plan();
  assert.equal(result.source, "sarpras");
  assert.equal(result.scope.type, "published_public_aggregate");
  assert.deepEqual(result.fields, PUBLIC_FIELDS);
  assert.equal(result.readOnly, true);
  assert.equal(result.cacheControl, "no-store");
});

test("rejects non-GET methods and private SARPRASIN operations", () => {
  assert.throws(() => plan({ method: "POST" }), { code: "read_only_method_required" });
  for (const operation of ["assets", "rooms", "summary", "reports", "history", "publishSummary", "createAsset"]) {
    assert.throws(() => plan({ operation }), { code: "sarpras_operation_not_allowed" });
  }
});

test("requires a validated Supabase UUID principal", () => {
  assert.throws(() => plan({ identity: null }), { code: "authenticated_portal_identity_required" });
  assert.throws(() => plan({ identity: { ...identity, subject: "bad" } }), { code: "authenticated_portal_identity_required" });
  assert.throws(() => plan({ identity: { ...identity, authProvider: "firebase" } }), { code: "authenticated_portal_identity_required" });
});

test("sanitizes Firestore metadata and unexpected sensitive fields", () => {
  const result = sanitizeSarprasPublicSummary({
    ...summary,
    _updateTime: "internal",
    nilaiPerolehan: 999999999,
    nomorSeri: "SERIAL-SECRET",
    users: [{ nama: "Siswa" }]
  });
  assert.deepEqual(Object.keys(result), PUBLIC_FIELDS);
  assert.equal(result.aset, 120);
  assert.equal("nilaiPerolehan" in result, false);
  assert.equal("_updateTime" in result, false);
  assert.equal("users" in result, false);
  assert.equal(Object.isFrozen(result), true);
});

test("rejects missing, malformed, negative, and out-of-range aggregate values", () => {
  assert.throws(() => sanitizeSarprasPublicSummary(null), { code: "sarpras_public_summary_invalid" });
  assert.throws(() => sanitizeSarprasPublicSummary({ ...summary, aset: -1 }), { code: "sarpras_public_summary_invalid" });
  assert.throws(() => sanitizeSarprasPublicSummary({ ...summary, tiketTerbuka: "4" }), { code: "sarpras_public_summary_invalid" });
  assert.throws(() => sanitizeSarprasPublicSummary({ ...summary, indeksKesehatan: 101 }), { code: "sarpras_public_summary_invalid" });
  assert.throws(() => sanitizeSarprasPublicSummary({ ...summary, updatedAt: "invalid" }), { code: "sarpras_public_summary_invalid" });
});

test("supports null health index when there are no assessed assets", () => {
  assert.equal(sanitizeSarprasPublicSummary({ ...summary, indeksKesehatan: null }).indeksKesehatan, null);
});
