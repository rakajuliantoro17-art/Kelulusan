const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");

const d = JSON.parse(fs.readFileSync(path.resolve(__dirname, "../data/prestasi.json"), "utf8"));

test("total prestasi = jumlah per tahun", () => {
    assert.strictEqual(d.per_tahun.reduce((a, t) => a + t.jumlah, 0), d.total_prestasi);
    assert.strictEqual(d.total_prestasi, 62);
});

test("peringkat sekarang 1307 dan riwayat memuat 1623 sebelumnya", () => {
    assert.strictEqual(d.ranking.posisi, 1307);
    const r = d.ranking.riwayat;
    assert.strictEqual(r[0].posisi, 1623);
    assert.strictEqual(r[r.length - 1].posisi, d.ranking.posisi);
    assert.ok(r[0].posisi - r[r.length - 1].posisi === 316);
});

test("daftar siswa terurut menurun dan tidak ada nama ganda", () => {
    const s = d.siswa_berprestasi;
    for (let i = 1; i < s.length; i++) assert.ok(s[i - 1].jumlah_prestasi >= s[i].jumlah_prestasi);
    assert.strictEqual(new Set(s.map((x) => x.nama.toLowerCase())).size, s.length);
    assert.ok(s.length <= d.siswa_total);
});

test("halaman membaca riwayat peringkat", () => {
    const js = fs.readFileSync(path.resolve(__dirname, "../js/prestasi.js"), "utf8");
    assert.ok(js.includes("data.ranking?.riwayat") && js.includes("trackRecordHTML"));
    new Function(js.replace(/^[\s\S]*$/, (x) => x)); // sintaks valid
});
