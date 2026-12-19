"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const PASS = "Sup3r-Admin-Passw0rd-Panjang!";
const UID = "123e4567-e89b-42d3-a456-426614174000";

function env(extra) {
  for (const k of ["ADMIN_USERNAME", "ADMIN_PASSWORD", "ADMIN_SESSION_SECRET", "HUMAS_SUPERADMIN_USER_ID"]) delete process.env[k];
  Object.assign(process.env, { ADMIN_USERNAME: "admin", ADMIN_PASSWORD: PASS, ADMIN_SESSION_SECRET: "s".repeat(40), HUMAS_SUPERADMIN_USER_ID: UID }, extra || {});
}
const lib = () => require("../lib/humas-superadmin");
const req = (ip) => ({ headers: { "x-forwarded-for": ip || "9.9.9.9" } });

test("login superadmin benar menerbitkan token yang terverifikasi dan terpetakan ke akun HUMAS", () => {
  env();
  const r = lib().login("Admin", PASS, req("1.1.1.1"));
  assert.equal(r.status, 200);
  const u = lib().verify(r.body.data.access_token);
  assert.deepEqual(u, { id: UID, email: "superadmin" });
  assert.equal(r.body.data.refresh_token, undefined);
});

test("password salah / username salah ditolak dengan pesan sama; 5 gagal -> 429", () => {
  env();
  const a = lib().login("admin", "salah", req("2.2.2.2"));
  const b = lib().login("bukan-admin", PASS, req("2.2.2.2"));
  assert.equal(a.status, 401); assert.equal(b.status, 401);
  assert.equal(a.body.message, b.body.message);
  for (let i = 0; i < 4; i++) lib().login("admin", "salah", req("2.2.2.2"));
  assert.equal(lib().login("admin", PASS, req("2.2.2.2")).status, 429);
});

test("password < 16 karakter tidak berlaku (aturan superadmin bersama)", () => {
  env({ ADMIN_PASSWORD: "pendek123" });
  assert.equal(lib().login("admin", "pendek123", req("3.3.3.3")).status, 401);
});

test("tanpa HUMAS_SUPERADMIN_USER_ID: kredensial benar -> 503 jelas, tidak ada token", () => {
  env({ HUMAS_SUPERADMIN_USER_ID: "" });
  const r = lib().login("admin", PASS, req("4.4.4.4"));
  assert.equal(r.status, 503);
  assert.equal(r.body.error, "superadmin_not_mapped");
  assert.equal(r.body.data, undefined);
});

test("UUID pemetaan tidak valid diperlakukan sebagai belum dikonfigurasi", () => {
  env({ HUMAS_SUPERADMIN_USER_ID: "bukan-uuid" });
  assert.equal(lib().login("admin", PASS, req("5.5.5.5")).status, 503);
});

test("token: kedaluwarsa, dirusak, kunci lain, aud lain, dan pemetaan berubah semua ditolak", () => {
  env();
  const { sign, verify, PREFIX } = lib();
  const t = sign(UID).token;
  assert.ok(verify(t));
  assert.equal(verify(t, Date.now() + 9 * 3600 * 1000), null);
  const [body, mac] = t.slice(PREFIX.length).split(".");
  assert.equal(verify(PREFIX + body + "." + mac.slice(0, -2) + "AA"), null);
  const forged = Buffer.from(JSON.stringify({ v: 1, aud: "humas-sa", sub: UID, exp: 9999999999 })).toString("base64url");
  assert.equal(verify(PREFIX + forged + "." + mac), null);
  assert.equal(verify("hsa1.abc"), null);
  assert.equal(verify("eyJhbGciOi.bukan.jwt"), null);
  process.env.HUMAS_SUPERADMIN_USER_ID = "123e4567-e89b-42d3-a456-426614174999";
  assert.equal(verify(t), null);
  env({ ADMIN_SESSION_SECRET: "z".repeat(40) });
  assert.equal(verify(t), null);
});

test("token modul lain (Kesiswaan/Akademik) tidak berlaku di HUMAS", () => {
  env();
  const { signToken } = require("../../kesiswaan/api/admin-auth");
  const other = signToken({ u: "admin", r: "komisi", exp: Math.floor(Date.now() / 1000) + 600 });
  assert.equal(lib().verify(other), null);
});

test("humas.js: jalur superadmin hanya untuk identitas tanpa '@', login Supabase tak berubah", () => {
  const src = fs.readFileSync(path.join(__dirname, "humas.js"), "utf8");
  assert.match(src, /!email\.includes\("@"\)/);
  assert.match(src, /humasSuperadmin\.verify\(token\)/);
  assert.match(src, /authGrant\(c,isLogin\?"password"/);
});

test("form login HUMAS menerima username (bukan type=email)", () => {
  for (const f of ["humas-alumni", "humas-proposal", "humas-perizinan", "humas-kemitraan", "humas-admin"]) {
    const html = fs.readFileSync(path.join(__dirname, "../../pintuku/dashboard", f + ".html"), "utf8");
    assert.match(html, /Email akun atau username<input name="email" type="text"/, f);
  }
});

test("handler HUMAS end-to-end: login superadmin -> /me memakai peran akun terpetakan dari user_roles", async () => {
  env();
  Object.assign(process.env, { SUPABASE_URL: "https://sb.example.test", SUPABASE_PUBLISHABLE_KEY: "pk", SUPABASE_SECRET_KEY: "sb_secret_x" });
  const handler = require("./humas.js");
  const mk = (method, query, body, headers) => ({ method, query, body, headers: Object.assign({ "x-forwarded-for": "7.7.7.7" }, headers || {}) });
  const run = (rq) => new Promise((resolve) => {
    const rs = { code: 200, setHeader() {}, status(c) { rs.code = c; return rs; }, json(b) { resolve({ code: rs.code, body: b }); }, end() { resolve({ code: rs.code }); } };
    Promise.resolve(handler(rq, rs)).catch((e) => resolve({ code: 500, error: String(e) }));
  });
  const realFetch = global.fetch;
  const calls = [];
  global.fetch = async (url) => {
    calls.push(String(url));
    if (String(url).includes("/rest/v1/user_roles")) return { ok: true, status: 200, json: async () => [{ role_code: "staff_humas" }] };
    throw new Error("tak boleh memanggil Supabase Auth untuk token superadmin: " + url);
  };
  try {
    const login = await run(mk("POST", { op: "login" }, { email: "admin", password: PASS }));
    assert.equal(login.code, 200, JSON.stringify(login));
    const token = login.body.data.access_token;
    const me = await run(mk("GET", { op: "me" }, {}, { authorization: "Bearer " + token }));
    assert.equal(me.code, 200, JSON.stringify(me));
    assert.equal(me.body.data.user.id, UID);
    assert.deepEqual(me.body.data.roles, ["staff_humas"]);
    assert.ok(calls.some((u) => u.includes("user_id=eq." + UID)));
    const bad = await run(mk("GET", { op: "me" }, {}, { authorization: "Bearer hsa1.x.y" }));
    assert.equal(bad.code, 401);
    const emailLogin = await run(mk("POST", { op: "login" }, { email: "x@sekolah.id", password: "salah" }));
    assert.notEqual(emailLogin.code, 200);
  } finally { global.fetch = realFetch; }
});
