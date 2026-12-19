"use strict";
/**
 * Login superadmin (ADMIN_USERNAME/ADMIN_PASSWORD) untuk modul HUMAS.
 *
 * HUMAS memakai Supabase Auth: setiap tulis memakai UUID pengguna nyata (FK ke
 * auth.users) dan peran dibaca dari tabel user_roles. Karena itu superadmin
 * DIPETAKAN ke satu akun HUMAS nyata lewat env HUMAS_SUPERADMIN_USER_ID.
 * Hak akses = peran akun itu di user_roles (tidak ada eskalasi di atasnya),
 * dan jejak audit tetap tercatat atas akun tersebut.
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
  const uid = mappedUserId();
  if (!k || !uid) return null;
  const parts = token.slice(PREFIX.length).split(".");
  if (parts.length !== 2) return null;
  const given = Buffer.from(parts[1], "base64url");
  const expected = mac(k, parts[0]);
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;
  let p;
  try { p = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8")); } catch (_) { return null; }
  if (!p || p.aud !== "humas-sa" || p.sub !== uid) return null;
  if (!p.exp || Math.floor((now || Date.now()) / 1000) >= p.exp) return null;
  return { id: uid, email: "superadmin" };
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

/** Identitas tanpa "@" = coba jalur superadmin. Hasil: { status, body } untuk dikirim. */
function login(identifier, password, req) {
  const k = failKey(req);
  if (limited(k)) return { status: 429, body: { success: false, error: "login_rate_limited", message: "Terlalu banyak percobaan gagal. Coba kembali dalam 10 menit." } };
  if (!superadminConfigured() || !matchSuperadmin(identifier, password)) {
    addFail(k);
    return { status: 401, body: { success: false, error: "login_failed", message: "Email atau kata sandi tidak sesuai." } };
  }
  if (!key() || !mappedUserId()) {
    return { status: 503, body: { success: false, error: "superadmin_not_mapped", message: "Login superadmin HUMAS belum dikonfigurasi (HUMAS_SUPERADMIN_USER_ID)." } };
  }
  failures.delete(k);
  logSuperadminLogin("humas", req);
  const s = sign(mappedUserId());
  return { status: 200, body: { success: true, data: { access_token: s.token, expires_in: s.expiresIn, user: { id: mappedUserId(), email: "superadmin" } } } };
}

module.exports = { PREFIX, login, verify, sign, mappedUserId, _failures: failures };
