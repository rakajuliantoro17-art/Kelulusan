"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");

const SECRET_PASS = "Sup3r-Admin-Passw0rd-Panjang!";

function setEnv(extra) {
  for (const k of ["ADMIN_USERNAME", "ADMIN_PASSWORD"]) delete process.env[k];
  Object.assign(process.env, {
    GOOGLE_SHEET_ID_SARPRAS: "sheet", GOOGLE_SHEET_ID_TU: "sheet",
    GOOGLE_SERVICE_ACCOUNT_EMAIL: "x@y.iam", GOOGLE_SERVICE_ACCOUNT_KEY: "key",
    SARPRAS_SESSION_SECRET: "s".repeat(40), TU_SESSION_SECRET: "t".repeat(40)
  }, extra);
}

function call(handlerPath, body) {
  const handler = require(path.resolve(__dirname, handlerPath));
  return new Promise(resolve => {
    const req = { method: "POST", headers: { "x-forwarded-for": "1.2.3.4" }, body: Object.assign({ action: "login" }, body), query: {} };
    const res = {
      statusCode: 200, headers: {}, setHeader(k, v) { this.headers[k] = v; },
      status(c) { this.statusCode = c; return this; },
      json(o) { resolve({ status: this.statusCode, body: o }); },
      end(t) { try { resolve({ status: this.statusCode, body: JSON.parse(t) }); } catch (e) { resolve({ status: this.statusCode, body: t }); } }
    };
    res.writeHead = (c) => { res.statusCode = c; };
    Promise.resolve(handler(req, res)).catch(e => resolve({ status: 500, body: String(e) }));
  });
}

const originalWarn = console.warn;
test.before(() => { console.warn = () => {}; });
test.after(() => { console.warn = originalWarn; });

const MODULES = [
  { nama: "sarpras", file: "./sarpras-auth.js", role: "admin_sarpras" },
  { nama: "tu", file: "../../TU/server/auth.js", role: "head_tu" }
];

for (const m of MODULES) {
  test(`${m.nama}: superadmin env berhasil login dengan peran tertinggi modul`, async () => {
    setEnv({ ADMIN_USERNAME: "rakaadmin", ADMIN_PASSWORD: SECRET_PASS });
    const r = await call(m.file, { username: "RakaAdmin", password: SECRET_PASS });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.success, true);
    assert.equal(r.body.session.role, m.role);
  });

  test(`${m.nama}: password superadmin salah tidak masuk lewat jalur superadmin`, async () => {
    setEnv({ ADMIN_USERNAME: "rakaadmin", ADMIN_PASSWORD: SECRET_PASS });
    const r = await call(m.file, { username: "rakaadmin", password: SECRET_PASS + "x" });
    assert.notEqual(r.status, 200);
  });

  test(`${m.nama}: password < 16 karakter menonaktifkan superadmin`, async () => {
    setEnv({ ADMIN_USERNAME: "rakaadmin", ADMIN_PASSWORD: "pendek123" });
    const r = await call(m.file, { username: "rakaadmin", password: "pendek123" });
    assert.notEqual(r.status, 200);
  });

  test(`${m.nama}: tanpa ADMIN_* superadmin nonaktif`, async () => {
    setEnv({});
    const r = await call(m.file, { username: "rakaadmin", password: SECRET_PASS });
    assert.notEqual(r.status, 200);
  });

  test(`${m.nama}: username kanonis superadmin diterima meski ADMIN_USERNAME berupa email`, async () => {
    setEnv({ ADMIN_USERNAME: "superadmin@pintuku.id", ADMIN_PASSWORD: SECRET_PASS });
    const r = await call(m.file, { username: "superadmin", password: SECRET_PASS });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.session.role, m.role);
  });
}

test("log login superadmin tidak memuat password", () => {
  setEnv({ ADMIN_USERNAME: "rakaadmin", ADMIN_PASSWORD: SECRET_PASS });
  const lib = require(path.resolve(__dirname, "../lib/superadmin.js"));
  let line = "";
  console.warn = (x) => { line = String(x); };
  lib.logSuperadminLogin("sarpras", { headers: { "x-forwarded-for": "9.9.9.9" } });
  console.warn = () => {};
  assert.match(line, /superadmin_login/);
  assert.ok(!line.includes(SECRET_PASS));
});


test("tu: superadmin tetap dapat login tanpa konfigurasi Google Sheets", async () => {
  setEnv({ ADMIN_USERNAME: "superadmin@pintuku.id", ADMIN_PASSWORD: SECRET_PASS });
  delete process.env.GOOGLE_SHEET_ID_TU;
  delete process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  delete process.env.GOOGLE_SERVICE_ACCOUNT_KEY;
  const r = await call("../../TU/server/auth.js", { username: "superadmin", password: SECRET_PASS });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.success, true);
  assert.equal(r.body.session.role, "head_tu");
});
