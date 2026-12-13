"use strict";
// Trainer Digital Kelas boleh mencatat absen, tapi hanya siswa Kelas Digital di kelas penugasannya.
const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const root = path.join(__dirname, "..", "api") + "/";

process.env.GOOGLE_SHEET_ID_ABSENSI = "sid";
process.env.ADMIN_USERNAME = "raka";
process.env.ADMIN_PASSWORD = "x".repeat(20);
process.env.ADMIN_SESSION_SECRET = "s".repeat(40);

const dicatat = [];
const gs = require(root + "_lib/gsheet");
gs.fetchSheetRows = async (nama) => {
    if (nama === "KELAS_DIGITAL") return [["NIS", "Nama", "Kelas"], ["17813", "GILANG", "XI-4"], ["18192", "SITI", "X-2"]];
    return [["Tanggal", "Waktu", "NIS"]];
};
require(root + "_lib/gsheet-write").appendRow = async (_id, _sheet, row) => { dicatat.push(row); };
require(root + "_lib/siswa-sync").ambilSiswa = async () => ({
    sumber: "kesiswaan",
    list: [
        { nis: "17813", nama: "GILANG", kelas: "XI-4" },
        { nis: "18192", nama: "SITI", kelas: "X-2" },
        { nis: "99999", nama: "BUKAN DIGITAL", kelas: "XI-4" }
    ]
});

const kes = require(path.join(__dirname, "..", "..", "kesiswaan", "api", "admin-auth.js"));
const handler = require(root + "absensi.js");
const exp = () => Math.floor(Date.now() / 1000) + 600;

function bearer(payload) {
    return { authorization: "Bearer " + kes.signToken(payload) };
}

async function kirim(headers, body) {
    let out; let code;
    await handler({ method: "POST", headers, body }, { setHeader() {}, status(c) { code = c; return this; }, json(b) { out = b; } });
    return { code, out };
}

const sesi = { mapel: "Digital", jamKe: "1" };

test("tanpa token ditolak 401", async () => {
    assert.strictEqual((await kirim({}, { nis: "17813", ...sesi })).code, 401);
});

test("trainer kelas XI-4 mencatat siswa XI-4 digital: berhasil", async () => {
    dicatat.length = 0;
    const r = await kirim(bearer({ u: "pak.trainer", r: "digital-kelas", k: ["XI-4"], exp: exp() }), { nis: "17813", ...sesi });
    assert.strictEqual(r.out.status, "recorded");
    assert.strictEqual(dicatat.length, 1);
});

test("trainer XI-4 tidak boleh mencatat siswa digital kelas lain (X-2)", async () => {
    dicatat.length = 0;
    const r = await kirim(bearer({ u: "pak.trainer", r: "digital-kelas", k: ["XI-4"], exp: exp() }), { nis: "18192", ...sesi });
    assert.strictEqual(r.out.status, "forbidden");
    assert.strictEqual(dicatat.length, 0);
});

test("trainer tidak boleh mencatat siswa yang bukan Kelas Digital", async () => {
    dicatat.length = 0;
    const r = await kirim(bearer({ u: "pak.trainer", r: "digital-kelas", k: ["XI-4"], exp: exp() }), { nis: "99999", ...sesi });
    assert.strictEqual(r.out.status, "forbidden");
    assert.strictEqual(dicatat.length, 0);
});

test("trainer tanpa penugasan kelas ditolak 403", async () => {
    const r = await kirim(bearer({ u: "pak.trainer", r: "digital-kelas", k: [], exp: exp() }), { nis: "17813", ...sesi });
    assert.strictEqual(r.code, 403);
});

test("wali kelas atau kesiswaan biasa tetap ditolak 401", async () => {
    for (const peran of ["walikelas", "kesiswaan"]) {
        const r = await kirim(bearer({ u: "bu.guru", r: peran, k: ["XI-4"], exp: exp() }), { nis: "17813", ...sesi });
        assert.strictEqual(r.code, 401, peran);
    }
});

test("admin env tetap bisa mencatat siswa mana pun", async () => {
    dicatat.length = 0;
    const r = await kirim(bearer({ u: "raka", exp: exp() }), { nis: "99999", ...sesi });
    assert.strictEqual(r.out.status, "recorded");
});
