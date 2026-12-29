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

const C = { baseUrl: "https://sb.example.test", adminKey: "sb_secret_x" };

/** fetch palsu Supabase: simpan user & peran di memori. */
function fakeSupabase(opts) {
  const o = Object.assign({ users: [], failCreate: false, failRole: false }, opts || {});
  const log = [];
  const f = async (url, init) => {
    const u = String(url); const method = (init && init.method) || "GET";
    log.push({ u, method, headers: (init && init.headers) || {}, body: init && init.body ? JSON.parse(init.body) : null });
    if (u.includes("/auth/v1/admin/users") && method === "GET") return { ok: true, status: 200, json: async () => ({ users: o.users }) };
    if (u.includes("/auth/v1/admin/users") && method === "POST") {
      if (o.failCreate) return { ok: false, status: 500, json: async () => ({}) };
      const user = { id: UID, email: JSON.parse(init.body).email };
      o.users.push(user);
      return { ok: true, status: 200, json: async () => user };
    }
    if (u.includes("/rest/v1/user_roles") && method === "POST") return { ok: !o.failRole, status: o.failRole ? 500 : 201, json: async () => ({}) };
    throw new Error("panggilan tak terduga: " + u);
  };
  return { f, log, o };
}
async function withFetch(fake, fn) {
  const real = global.fetch; global.fetch = fake.f;
  try { return await fn(); } finally { global.fetch = real; }
}

test("login superadmin: akun HUMAS khusus dibuat otomatis, hanya peran staff_humas, token terverifikasi", async () => {
  env({ HUMAS_SUPERADMIN_USER_ID: "" }); lib()._resetCache();
  const fake = fakeSupabase();
  const r = await withFetch(fake, () => lib().login("Admin", PASS, req("1.1.1.1"), C));
  assert.equal(r.status, 200);
  assert.deepEqual(lib().verify(r.body.data.access_token), { id: UID, email: "superadmin" });
  assert.equal(r.body.data.refresh_token, undefined);
  const create = fake.log.find((x) => x.method === "POST" && x.u.includes("/auth/v1/admin/users"));
  assert.equal(create.body.email, lib().SA_EMAIL);
  assert.equal(create.body.email_confirm, true);
  assert.ok(create.body.password.length >= 32);
  const role = fake.log.find((x) => x.u.includes("/rest/v1/user_roles"));
  assert.equal(role.body.role_code, "staff_humas");
  assert.equal(role.headers["Content-Profile"], "humas");
  assert.match(role.headers.Prefer, /ignore-duplicates/);
  assert.ok(!fake.log.some((x) => x.body && ["principal", "vice_principal_humas", "system_operator"].includes(x.body.role_code)));
});

test("login kedua memakai cache; akun yang sudah ada dipakai ulang tanpa membuat baru", async () => {
  env({ HUMAS_SUPERADMIN_USER_ID: "" }); lib()._resetCache();
  const fake = fakeSupabase({ users: [{ id: UID, email: "SuperAdmin@pintuku.local" }] });
  await withFetch(fake, () => lib().login("admin", PASS, req("1.1.1.2"), C));
  assert.ok(!fake.log.some((x) => x.method === "POST" && x.u.includes("/auth/v1/admin/users")));
  const n = fake.log.length;
  const r2 = await withFetch(fake, () => lib().login("admin", PASS, req("1.1.1.2"), C));
  assert.equal(r2.status, 200);
  assert.equal(fake.log.length, n);
});

test("env HUMAS_SUPERADMIN_USER_ID menjadi override tanpa menyentuh Supabase", async () => {
  env(); lib()._resetCache();
  const fake = fakeSupabase();
  const r = await withFetch(fake, () => lib().login("admin", PASS, req("1.1.1.3"), C));
  assert.equal(r.status, 200);
  assert.equal(fake.log.length, 0);
  assert.equal(lib().verify(r.body.data.access_token).id, UID);
});

test("gagal menyiapkan akun/peran -> 503 tanpa token", async () => {
  env({ HUMAS_SUPERADMIN_USER_ID: "" });
  lib()._resetCache();
  let r = await withFetch(fakeSupabase({ failCreate: true }), () => lib().login("admin", PASS, req("1.1.1.4"), C));
  assert.equal(r.status, 503); assert.equal(r.body.error, "superadmin_provision_failed"); assert.equal(r.body.data, undefined);
  lib()._resetCache();
  r = await withFetch(fakeSupabase({ failRole: true }), () => lib().login("admin", PASS, req("1.1.1.5"), C));
  assert.equal(r.status, 503);
});

test("password salah / username salah ditolak dengan pesan sama; 5 gagal -> 429", async () => {
  env();
  const a = await lib().login("admin", "salah", req("2.2.2.2"), C);
  const b = await lib().login("bukan-admin", PASS, req("2.2.2.2"), C);
  assert.equal(a.status, 401); assert.equal(b.status, 401);
  assert.equal(a.body.message, b.body.message);
  for (let i = 0; i < 4; i++) await lib().login("admin", "salah", req("2.2.2.2"), C);
  assert.equal((await lib().login("admin", PASS, req("2.2.2.2"), C)).status, 429);
});

test("password < 16 karakter tidak berlaku (aturan superadmin bersama)", async () => {
  env({ ADMIN_PASSWORD: "pendek123" });
  assert.equal((await lib().login("admin", "pendek123", req("3.3.3.3"), C)).status, 401);
});

test("token: kedaluwarsa, dirusak, kunci lain, aud lain, dan override berubah semua ditolak", () => {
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
  assert.equal(verify(t), null); // env override berubah -> token lama tidak berlaku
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


test("canonical username superadmin works in HUMAS when ADMIN_USERNAME is an email", async () => {
  env({ ADMIN_USERNAME: "superadmin@pintuku.id" });
  const result = await lib().login("superadmin", PASS, req("8.8.8.8"), C);
  assert.equal(result.status, 200, JSON.stringify(result));
  assert.equal(result.body.data.user.email, "superadmin");
  assert.equal(lib().verify(result.body.data.access_token).id, UID);
});
