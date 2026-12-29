"use strict";
/**
 * Superadmin dari environment variable (ADMIN_USERNAME / ADMIN_PASSWORD).
 *
 * - Aktif hanya jika kedua variabel terisi DAN password minimal 16 karakter.
 * - Username kanonis "superadmin" diterima sebagai alias global, sementara
 *   username ADMIN_USERNAME lama tetap didukung untuk kompatibilitas.
 * - Setiap modul tetap menerbitkan dan memverifikasi token dengan secret sendiri.
 * - Pembandingan timing-safe; login berhasil dicatat tanpa password.
 */
const crypto = require("crypto");

const MIN_PASSWORD_LENGTH = 16;
const CANONICAL_USERNAME = "superadmin";

function digest(value) {
  return crypto.createHash("sha256").update(String(value)).digest();
}

function superadminConfigured() {
  const user = String(process.env.ADMIN_USERNAME || "").trim();
  const pass = String(process.env.ADMIN_PASSWORD || "");
  return user.length > 0 && pass.length >= MIN_PASSWORD_LENGTH;
}

function matchSuperadmin(username, password) {
  if (!superadminConfigured()) return false;
  const givenUser = String(username || "").trim().toLowerCase();
  const expectedUser = String(process.env.ADMIN_USERNAME || "").trim().toLowerCase();
  // The canonical alias is intentionally independent of the legacy env label.
  // It does not create a second credential: both names require the same strong
  // server-side ADMIN_PASSWORD and are subject to each module's own session key.
  const userOk = crypto.timingSafeEqual(digest(givenUser), digest(expectedUser)) ||
    crypto.timingSafeEqual(digest(givenUser), digest(CANONICAL_USERNAME));
  const passOk = crypto.timingSafeEqual(digest(password), digest(process.env.ADMIN_PASSWORD));
  return userOk && passOk;
}

function logSuperadminLogin(modul, req) {
  const ip = String((req && req.headers && req.headers["x-forwarded-for"]) || "").split(",")[0].trim() || "unknown";
  console.warn(JSON.stringify({ event: "superadmin_login", modul, ip, at: new Date().toISOString() }));
}

module.exports = { MIN_PASSWORD_LENGTH, CANONICAL_USERNAME, superadminConfigured, matchSuperadmin, logSuperadminLogin };
