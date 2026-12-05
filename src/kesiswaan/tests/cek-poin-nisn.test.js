"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");

process.env.ADMIN_PASSWORD = "x";
process.env.ADMIN_SESSION_SECRET = "s".repeat(40);

const api = path.resolve(__dirname, "../api");
const K = require(path.join(api, "_lib/kesiswaan"));
K.loadSiswa = async () => [
    { nis: "17813", nama: "A", kelas: "XI-4", nisn: "0012345678" },
    { nis: "17814", nama: "B", kelas: "XI-4", nisn: "" }
];
K.loadPelanggaran = async () => [];
let stafLogin = false;
require(path.join(api, "admin-auth")).verifyAdmin = () => (stafLogin ? { ok: true, configured: true } : { ok: false, configured: true });
delete require.cache[path.join(api, "cek-poin.js")];
const handler = require(path.join(api, "cek-poin.js"));
const QR = require(path.join(api, "_lib/h/qr"));

let ipCounter = 0;
async function call(query, ip) {
    const req = { method: "GET", query, headers: { "x-forwarded-for": ip || ("10.0.0." + (++ipCounter)) } };
    let out;
    const res = { setHeader() {}, status(c) { this.code = c; return this; }, json(b) { out = { status: this.code, body: b }; } };
    await handler(req, res);
    return out;
}

test.beforeEach(() => { delete process.env.CEKPOIN_NIS_SAJA_OFF; stafLogin = false; });

test("masa transisi: NIS saja masih diterima", async () => {
    const r = await call({ nis: "17813" });
    assert.equal(r.status, 200);
});

test("NIS + NISN benar diterima", async () => {
    const r = await call({ nis: "17813", nisn: "0012345678" });
    assert.equal(r.status, 200);
    assert.equal(r.body.data.nis, "17813");
});

test("NISN salah ditolak dengan pesan seragam", async () => {
    const r = await call({ nis: "17813", nisn: "9999999999" });
    assert.equal(r.status, 404);
    assert.match(r.body.message, /tidak cocok/);
});

test("NIS tak dikenal dengan NISN apa pun: pesan sama (tidak membocorkan)", async () => {
    const r = await call({ nis: "99999", nisn: "0012345678" });
    assert.equal(r.status, 404);
    assert.match(r.body.message, /tidak cocok/);
});

test("siswa tanpa NISN diarahkan ke QR/wali kelas", async () => {
    const r = await call({ nis: "17814", nisn: "0012345678" });
    assert.equal(r.status, 403);
    assert.match(r.body.message, /QR|wali kelas/);
});

test("CEKPOIN_NIS_SAJA_OFF=1 menolak NIS saja untuk publik", async () => {
    process.env.CEKPOIN_NIS_SAJA_OFF = "1";
    const r = await call({ nis: "17813" });
    assert.equal(r.status, 400);
    assert.equal(r.body.code, "nisn_required");
});

test("CEKPOIN_NIS_SAJA_OFF=1: NIS+NISN dan QR tetap diterima", async () => {
    process.env.CEKPOIN_NIS_SAJA_OFF = "1";
    assert.equal((await call({ nis: "17813", nisn: "0012345678" })).status, 200);
    assert.equal((await call({ kode: QR.kodeUntuk("17813") })).status, 200);
});

test("CEKPOIN_NIS_SAJA_OFF=1: staf login tetap bisa NIS saja", async () => {
    process.env.CEKPOIN_NIS_SAJA_OFF = "1";
    stafLogin = true;
    assert.equal((await call({ nis: "17813" })).status, 200);
});

test("percobaan NISN salah dibatasi per NIS meski IP berganti", async () => {
    let last;
    for (let i = 0; i < 11; i++) last = await call({ nis: "17813", nisn: "11111111" + String(10 + i) });
    assert.equal(last.status, 429);
    const benar = await call({ nis: "17813", nisn: "0012345678" });
    assert.equal(benar.status, 429, "terkunci sementara walau NISN benar");
});
