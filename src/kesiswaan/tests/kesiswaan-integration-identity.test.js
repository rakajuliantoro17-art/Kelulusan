"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { resolveIntegrationAccount } = require("../api/admin-auth");

test("returns only normalized identity attributes, never password fields", () => {
  const result = resolveIntegrationAccount("guru01", [{
    username: "Guru01",
    nama: "Guru Satu",
    password: "must-not-leak",
    aktif: true,
    peran: "wali-kelas",
    kelas: ["x-1", "X-1", "xi-2"]
  }]);

  assert.deepEqual(result, {
    username: "Guru01",
    roles: ["walikelas"],
    classes: ["X-1", "XI-2"]
  });
  assert.equal(Object.hasOwn(result, "password"), false);
  assert.equal(Object.hasOwn(result, "nama"), false);
});

test("fails closed for missing, inactive, or ambiguous source accounts", () => {
  assert.equal(resolveIntegrationAccount(" ", []), null);
  assert.equal(resolveIntegrationAccount("guru01", []), null);
  assert.equal(resolveIntegrationAccount("guru01", [{ username: "guru01", aktif: false }]), null);
  assert.equal(resolveIntegrationAccount("guru01", [
    { username: "guru01", aktif: true, peran: "komisi" },
    { username: "GURU01", aktif: true, peran: "kesiswaan" }
  ]), null);
});

test("allows the configured fallback administrator only when uniquely matched", () => {
  const fallback = { username: "admin-kesiswaan", peran: "komisi", kelas: [] };
  assert.deepEqual(
    resolveIntegrationAccount("ADMIN-KESISWAAN", [], fallback),
    { username: "admin-kesiswaan", roles: ["komisi"], classes: [] }
  );
  assert.equal(resolveIntegrationAccount("admin-kesiswaan", [
    { username: "admin-kesiswaan", aktif: true, peran: "komisi" }
  ], fallback), null);
});

test("requires an explicit active flag for source accounts", () => {
  assert.equal(resolveIntegrationAccount("guru01", [{ username: "guru01", peran: "walikelas" }]), null);
  assert.equal(resolveIntegrationAccount("guru01", [{ username: "guru01", aktif: false, peran: "walikelas" }]), null);
  assert.deepEqual(resolveIntegrationAccount("guru01", [{ username: "guru01", aktif: true, peran: "walikelas" }]), { username: "guru01", roles: ["walikelas"], classes: [] });
});

test("rejects malformed or excessive source usernames", () => {
  assert.equal(resolveIntegrationAccount("x".repeat(65), []), null);
});

test("fails closed for unknown roles instead of upgrading them to komisi", () => {
  assert.equal(resolveIntegrationAccount("guru01", [
    { username: "guru01", aktif: true, peran: "guru" }
  ]), null);
  assert.equal(resolveIntegrationAccount("guru01", [
    { username: "guru01", aktif: true, peran: "walikelas,superadmin" }
  ]), null);
});
