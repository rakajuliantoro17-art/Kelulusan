"use strict";
/**
 * Login superadmin (ADMIN_USERNAME/ADMIN_PASSWORD) untuk modul HUMAS.
 *
 * HUMAS memakai Supabase Auth: setiap tulis memakai UUID pengguna nyata (FK ke
 * auth.users) dan peran dibaca dari tabel user_roles. Superadmin karenanya
 * dipetakan ke satu akun HUMAS nyata:
 *   - bila env HUMAS_SUPERADMIN_USER_ID diisi -> memakai akun itu (override);
 *   - bila kosong -> server menyiapkan akun khusus "superadmin@pintuku.local"
 *     (kata sandi acak yang tidak pernah dipakai, tidak bisa login via email)
 *     dan memberinya HANYA peran staff_humas. Peran persetujuan (wakil kepala
 *     sekolah / kepala sekolah) tidak pernah diberikan otomatis.
 * Hak akses selalu = peran aktif akun itu di user_roles; mencabut peran di
 * tabel tetap berlaku. Jejak audit tercatat atas akun tersebut.
 *
 * Token: "hsa1.<payload>.<mac>", HMAC-SHA256 dengan kunci turunan dari
 * ADMIN_SESSION_SECRET + label khusus HUMAS (token modul lain tidak berlaku di
 * sini dan sebaliknya). Berlaku 8 jam, tanpa refresh token.
 */
const crypto = require("crypto");
const { matchSuperadmin, superadminConfigured, logSuperadminLogin } = require("./superadmin");

const PREFIX = "hsa1.";
const TTL_SECONDS = 8 * 60 * 60;
const MAX_FAILS = 5;
const WINDOW_MS = 10 * 60 * 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const failures = new Map();

function key() {
  const secret = String(process.env.ADMIN_SESSION_SECRET || "");
  if (secret.length < 16) return null;
  return crypto.createHmac("sha256", secret).update("pintuku-humas-superadmin-v1").digest();
}
function mappedUserId() {
  const v = String(process.env.HUMAS_SUPERADMIN_USER_ID || "").trim().toLowerCase();
  return UUID.test(v) ? v : "";
}
const b64 = (s) => Buffer.from(s).toString("base64url");
function mac(k, body) { return crypto.createHmac("sha256", k).update(body).digest(); }

function sign(uid, now) {
  const k = key();
  const exp = Math.floor((now || Date.now()) / 1000) + TTL_SECONDS;
  const body = b64(JSON.stringify({ v: 1, aud: "humas-sa", sub: uid, exp }));
  return { token: PREFIX + body + "." + mac(k, body).toString("base64url"), expiresIn: TTL_SECONDS };
}

/** token -> { id, email } atau null. Pemetaan akun dicek ulang tiap request. */
function verify(token, now) {
  if (typeof token !== "string" || !token.startsWith(PREFIX)) return null;
  const k = key();
  if (!k) return null;
  const fixed = mappedUserId();
  const parts = token.slice(PREFIX.length).split(".");
  if (parts.length !== 2) return null;
  const given = Buffer.from(parts[1], "base64url");
  const expected = mac(k, parts[0]);
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;
  let p;
  try { p = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8")); } catch (_) { return null; }
  if (!p || p.aud !== "humas-sa" || typeof p.sub !== "string" || !UUID.test(p.sub)) return null;
  if (fixed && p.sub !== fixed) return null;
  if (!p.exp || Math.floor((now || Date.now()) / 1000) >= p.exp) return null;
  return { id: p.sub, email: "superadmin" };
}

function failKey(req) {
  return String((req.headers && req.headers["x-forwarded-for"]) || "").split(",")[0].trim() || "unknown";
}
function limited(k) {
  const it = failures.get(k);
  if (!it || Date.now() > it.resetAt) { failures.delete(k); return false; }
  return it.count >= MAX_FAILS;
}
function addFail(k) {
  const it = failures.get(k);
  if (!it || Date.now() > it.resetAt) failures.set(k, { count: 1, resetAt: Date.now() + WINDOW_MS });
  else it.count += 1;
  if (failures.size > 2000) failures.clear();
}

const SA_EMAIL = "superadmin@pintuku.local";
let cachedUid = "";

function svcHeaders(c, extra) {
  const h = { apikey: c.adminKey, Accept: "application/json" };
  if (!String(c.adminKey).startsWith("sb_secret_")) h.Authorization = "Bearer " + c.adminKey;
  return Object.assign(h, extra || {});
}
async function jfetch(url, opt) {
  const r = await fetch(url, Object.assign({ signal: AbortSignal.timeout(10000) }, opt));
  let body = null; try { body = await r.json(); } catch (_) {}
  return { r, body };
}
async function findAuthUser(c) {
  for (let page = 1; page <= 25; page++) {
    const { r, body } = await jfetch(c.baseUrl + "/auth/v1/admin/users?page=" + page + "&per_page=200", { headers: svcHeaders(c) });
    if (!r.ok || !body) return "";
    const users = Array.isArray(body.users) ? body.users : (Array.isArray(body) ? body : []);
    const hit = users.find((u) => u && String(u.email || "").toLowerCase() === SA_EMAIL);
    if (hit && UUID.test(String(hit.id))) return String(hit.id);
    if (users.length < 200) return "";
  }
  return "";
}

/** UUID akun HUMAS untuk superadmin: env override, atau siapkan akun khusus (idempoten). */
async function ensureUser(c) {
  const fixed = mappedUserId();
  if (fixed) return fixed;
  if (cachedUid) return cachedUid;
  let uid = await findAuthUser(c);
  if (!uid) {
    const created = await jfetch(c.baseUrl + "/auth/v1/admin/users", {
      method: "POST",
      headers: svcHeaders(c, { "Content-Type": "application/json" }),
      body: JSON.stringify({ email: SA_EMAIL, password: crypto.randomBytes(32).toString("base64url"), email_confirm: true, app_metadata: { pintuku_superadmin: true } })
    });
    if (created.r.ok && created.body && UUID.test(String(created.body.id))) uid = String(created.body.id);
    else uid = await findAuthUser(c); // sudah ada / balapan antar permintaan
  }
  if (!uid) throw new Error("superadmin_user_unavailable");
  // Hanya staff_humas. ignore-duplicates: peran yang sengaja dicabut tidak dihidupkan lagi.
  const role = await jfetch(c.baseUrl + "/rest/v1/user_roles?on_conflict=user_id,role_code", {
    method: "POST",
    headers: svcHeaders(c, { "Content-Type": "application/json", "Content-Profile": "humas", Prefer: "resolution=ignore-duplicates,return=minimal" }),
    body: JSON.stringify({ user_id: uid, role_code: "staff_humas", assigned_by: uid, notes: "Superadmin PINTUKU (otomatis)" })
  });
  if (!role.r.ok) throw new Error("superadmin_role_unavailable");
  cachedUid = uid;
  return uid;
}

/** Identitas tanpa "@" = coba jalur superadmin. Hasil: { status, body } untuk dikirim. */
async function login(identifier, password, req, c) {
  const k = failKey(req);
  if (limited(k)) return { status: 429, body: { success: false, error: "login_rate_limited", message: "Terlalu banyak percobaan gagal. Coba kembali dalam 10 menit." } };
  if (!superadminConfigured() || !matchSuperadmin(identifier, password)) {
    addFail(k);
    return { status: 401, body: { success: false, error: "login_failed", message: "Email atau kata sandi tidak sesuai." } };
  }
  if (!key()) {
    return { status: 503, body: { success: false, error: "superadmin_not_configured", message: "Login superadmin HUMAS membutuhkan ADMIN_SESSION_SECRET." } };
  }
  let uid;
  try { uid = await ensureUser(c); }
  catch (e) {
    console.error("humas superadmin provision:", e && e.message);
    return { status: 503, body: { success: false, error: "superadmin_provision_failed", message: "Akun superadmin HUMAS belum dapat disiapkan. Periksa SUPABASE_SECRET_KEY dan skema HUMAS." } };
  }
  failures.delete(k);
  logSuperadminLogin("humas", req);
  const s = sign(uid);
  return { status: 200, body: { success: true, data: { access_token: s.token, expires_in: s.expiresIn, user: { id: uid, email: "superadmin" } } } };
}

module.exports = { PREFIX, SA_EMAIL, login, verify, sign, mappedUserId, ensureUser, _failures: failures, _resetCache() { cachedUid = ""; } };
