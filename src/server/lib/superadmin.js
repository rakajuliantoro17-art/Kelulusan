"use strict";
/**
 * Superadmin dari environment variable (ADMIN_USERNAME / ADMIN_PASSWORD).
 *
 * - Aktif hanya jika kedua variabel terisi DAN password minimal 16 karakter
 *   (memaksa password panjang; password lama yang pendek otomatis tidak berlaku).
 * - Dipakai modul Sarpras dan TU sebagai login pelengkap di luar tab Pengguna.
 *   Setiap modul tetap menerbitkan token dengan secret-nya sendiri.
 * - Pembandingan timing-safe; setiap login berhasil dicatat ke log runtime Vercel
 *   (tanpa password).
 */
const crypto = require("crypto");

const MIN_PASSWORD_LENGTH = 16;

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
  const expectedUser = String(process.env.ADMIN_USERNAME || "").trim().toLowerCase();
  const userOk = crypto.timingSafeEqual(digest(String(username || "").trim().toLowerCase()), digest(expectedUser));
  const passOk = crypto.timingSafeEqual(digest(password), digest(process.env.ADMIN_PASSWORD));
  return userOk && passOk;
}

function logSuperadminLogin(modul, req) {
  const ip = String((req && req.headers && req.headers["x-forwarded-for"]) || "").split(",")[0].trim() || "unknown";
  console.warn(JSON.stringify({ event: "superadmin_login", modul, ip, at: new Date().toISOString() }));
}

module.exports = { MIN_PASSWORD_LENGTH, superadminConfigured, matchSuperadmin, logSuperadminLogin };
