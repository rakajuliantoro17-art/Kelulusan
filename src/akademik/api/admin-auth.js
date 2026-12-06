/*
==========================================================
SMANSASOO Academic Portal
POST /api/admin-auth  (login)
GET  /api/admin-auth  (verify token)
==========================================================
Digabung jadi SATU file (dulu dua: admin-login.js +
admin-verify.js) karena paket Vercel Hobby membatasi
maksimal 12 Serverless Functions per deployment -- lihat
docs/ADMIN-AUTH.md.

POST: cek username + password admin DI SERVER, lalu kembalikan
token bertanda tangan (HMAC-SHA256) yang berlaku 8 jam.

Autentikasi ditutup sampai environment Vercel mengatur:
  ADMIN_USERNAME        nama akun admin (opsional, default: admin)
  ADMIN_PASSWORD        kata sandi admin
  ADMIN_SESSION_SECRET  rahasia acak minimal 32 karakter

Tidak ada password hash atau signing secret bawaan di source code.


Perlindungan tebak password: maksimal 5 gagal per IP per 10
menit (disimpan di Upstash kalau UPSTASH_REDIS_REST_* terisi,
kalau tidak, di memori instance -- cukup sebagai pengaman dasar).

POST body  : { "username": "...", "password": "..." }
POST respon: 200 { success, token, expiresAt, username }
             401 salah | 429 terlalu banyak percobaan

GET header : Authorization: Bearer <token>
GET respon : 200 { valid: true, username, expiresAt }
             401 { valid: false }

Endpoint LAIN yang perlu dilindungi (mis. yang menulis absensi)
memakai verifyAdmin() yang di-export di bawah -- lihat panduan
di docs/ADMIN-AUTH.md.
==========================================================
*/

const crypto = require("crypto");

const TTL_SECONDS = 8 * 60 * 60;
const MAX_FAILS = 5;
const WINDOW_SECONDS = 10 * 60;

// Nama akun boleh memakai nilai bawaan; kata sandi dan signing secret wajib dari environment.
const DEFAULT_USERNAME = "admin";

const memFails = new Map();

function sha(value) {

    return crypto.createHash("sha256").update(String(value)).digest();

}

function safeEqual(a, b) {

    return crypto.timingSafeEqual(sha(a), sha(b));

}

function b64url(buffer) {

    return Buffer.from(buffer).toString("base64url");

}

function adminUsername() {

    return process.env.ADMIN_USERNAME || DEFAULT_USERNAME;

}

function authConfigured() {
    return Boolean(
        process.env.ADMIN_PASSWORD &&
        process.env.ADMIN_SESSION_SECRET &&
        process.env.ADMIN_SESSION_SECRET.length >= 32
    );
}

function passwordMatches(password) {
    return authConfigured() && safeEqual(password, process.env.ADMIN_PASSWORD);
}

function signingSecret() {
    return authConfigured() ? process.env.ADMIN_SESSION_SECRET : "";
}

function signToken(payload) {

    const body = b64url(JSON.stringify(payload));
    const mac = crypto.createHmac("sha256", signingSecret()).update(body).digest();

    return body + "." + b64url(mac);

}

/* ==========================================
   VERIFIKASI TOKEN (dipakai GET di bawah,
   dan di-export untuk endpoint lain)
========================================== */

function verifyAdmin(req) {

    if (!authConfigured()) return { ok: false, configured: false };

    const header = String(req.headers.authorization || "");
    const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
    const parts = token.split(".");

    if (parts.length !== 2) return { ok: false, configured: true };

    const expected = crypto.createHmac("sha256", signingSecret()).update(parts[0]).digest();
    let given;

    try {
        given = Buffer.from(parts[1], "base64url");
    } catch (e) {
        return { ok: false, configured: true };
    }

    if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) {
        return { ok: false, configured: true };
    }

    let payload;

    try {
        payload = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
    } catch (e) {
        return { ok: false, configured: true };
    }

    if (!payload || !payload.exp || Math.floor(Date.now() / 1000) >= payload.exp) {
        return { ok: false, configured: true };
    }

    // Hanya akun admin dari env yang boleh. Token akun per-guru dari Kesiswaan memakai
    // secret yang sama, jadi harus ditolak di sini: username harus admin, peran kosong/"komisi",
    // dan tidak boleh membawa daftar kelas (wali kelas).
    const peran = String(payload.r || "komisi").trim().toLowerCase();
    const punyaKelas = Array.isArray(payload.k) && payload.k.length > 0;
    if (String(payload.u || "").toLowerCase() !== adminUsername().toLowerCase() || peran !== "komisi" || punyaKelas) {
        return { ok: false, configured: true, forbidden: true };
    }

    return { ok: true, configured: true, username: payload.u, expiresAt: payload.exp };

}

/* ==========================================
   LOGIN (POST) -- pembatas percobaan gagal
========================================== */

function clientIp(req) {

    const forwarded = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();

    return forwarded || (req.socket && req.socket.remoteAddress) || "unknown";

}

async function upstash(commands) {

    const url = process.env.UPSTASH_REDIS_REST_URL;
    const token = process.env.UPSTASH_REDIS_REST_TOKEN;

    if (!url || !token) return null;

    try {

        const response = await fetch(url.replace(/\/$/, "") + "/pipeline", {
            method: "POST",
            headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
            body: JSON.stringify(commands)
        });

        if (!response.ok) return null;

        return await response.json();

    } catch (e) {

        return null;

    }

}

async function getFails(key) {

    const data = await upstash([["GET", key]]);

    if (data && data[0]) return Number(data[0].result) || 0;

    const entry = memFails.get(key);

    if (!entry || Date.now() > entry.reset) return 0;

    return entry.count;

}

async function addFail(key) {

    const data = await upstash([["INCR", key], ["EXPIRE", key, WINDOW_SECONDS]]);

    if (data) return;

    const entry = memFails.get(key);

    if (!entry || Date.now() > entry.reset) {
        memFails.set(key, { count: 1, reset: Date.now() + WINDOW_SECONDS * 1000 });
    } else {
        entry.count++;
    }

}

async function clearFails(key) {

    await upstash([["DEL", key]]);
    memFails.delete(key);

}

function readBody(req) {

    let body = req.body;

    if (typeof body === "string") {
        try { body = JSON.parse(body); } catch (e) { body = {}; }
    }

    return body && typeof body === "object" ? body : {};

}

async function handleLogin(req, res) {

    if (!authConfigured()) {
        return res.status(503).json({
            success: false,
            configured: false,
            message: "Login admin belum dikonfigurasi. Atur ADMIN_PASSWORD dan ADMIN_SESSION_SECRET (minimal 32 karakter) di environment Vercel."
        });
    }

    const adminUser = adminUsername();

    const key = "adminfail:" + clientIp(req);

    if ((await getFails(key)) >= MAX_FAILS) {
        return res.status(429).json({
            success: false,
            message: "Terlalu banyak percobaan gagal. Coba lagi dalam 10 menit."
        });
    }

    const body = readBody(req);
    const username = String(body.username || "").trim();
    const password = String(body.password || "");

    // keduanya selalu dihitung (tanpa short-circuit) supaya waktu respons seragam
    const userOk = safeEqual(username, adminUser);
    const passOk = passwordMatches(password);

    if (!(userOk && passOk)) {

        await addFail(key);
        await new Promise((resolve) => setTimeout(resolve, 500));

        return res.status(401).json({ success: false, message: "Username atau password salah." });

    }

    await clearFails(key);

    const now = Math.floor(Date.now() / 1000);
    const exp = now + TTL_SECONDS;

    return res.status(200).json({
        success: true,
        token: signToken({ u: adminUser, iat: now, exp }),
        expiresAt: exp,
        username: adminUser
    });

}

function handleVerify(req, res) {

    const result = verifyAdmin(req);

    if (!result.ok) {
        return res.status(401).json({ valid: false });
    }

    return res.status(200).json({ valid: true, username: result.username, expiresAt: result.expiresAt });

}

module.exports = async function handler(req, res) {

    res.setHeader("Cache-Control", "no-store");

    if (req.method === "POST") return handleLogin(req, res);
    if (req.method === "GET") return handleVerify(req, res);

    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ success: false, message: "Metode tidak diizinkan." });

};

module.exports.verifyAdmin = verifyAdmin;
module.exports.authConfigured = authConfigured;
module.exports.signToken = signToken;
