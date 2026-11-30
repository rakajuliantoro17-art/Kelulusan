"use strict";
const assert = require("assert");
const api = require("../api/kelas-digital-rekap.js");
const seed = require("../data/kelas-digital.json");
assert.strictEqual(seed.length, 30);
assert.strictEqual(new Set(seed.map((s) => s.nis)).size, 30, "NIS harus unik");
const ang = [{ nis: "1", nama: "A", kelas: "X-1" }, { nis: "2", nama: "B", kelas: "XI-3" }];
const rows = [["Tanggal", "Waktu", "NIS", "Nama", "Kelas", "Mapel", "Jam Ke", "Status"],
  ["2026-11-02", "07:00", "1", "A", "X-1", "Informatika", "1", "Hadir"],
  ["2026-11-02", "07:01", "1", "A", "X-1", "Informatika", "1", "Hadir"],      // dobel scan sesi sama
  ["2026-11-02", "07:02", "2", "B", "XI-3", "Informatika", "1", "Sakit"],
  ["2026-11-03", "07:00", "2", "B", "XI-3", "Informatika", "1", "Hadir"],
  ["2026-11-03", "07:00", "999", "Luar", "X-9", "Informatika", "1", "Hadir"]];  // bukan anggota
let r = api._rekap(ang, rows, "", "", "");
assert.strictEqual(r.totalSesi, 2);
const a = r.siswa.find((s) => s.nis === "1"), b = r.siswa.find((s) => s.nis === "2");
assert.deepStrictEqual([a.hadir, a.tidakTercatat, a.persenHadir], [1, 1, 50]);
assert.deepStrictEqual([b.hadir, b.sakit, b.tidakTercatat], [1, 1, 0]);
r = api._rekap(ang, rows, "2026-11-03", "", "");
assert.strictEqual(r.totalSesi, 1);
assert.strictEqual(api._statusKunci("Alpa"), "alfa");
console.log("kelas-digital-rekap ok");
