"use strict";
// /api/absensi-students menandai siswa kelas digital (dipakai filter cetak kartu).
const assert = require("assert");
const root = require("path").join(__dirname, "..", "api") + "/";
process.env.GOOGLE_SHEET_ID_ABSENSI = "sid";
delete process.env.ADMIN_USERNAME; delete process.env.ADMIN_PASSWORD;
const gs = require(root + "_lib/gsheet");
gs.fetchSheetRows = async (nama) => {
  if (nama !== "KELAS_DIGITAL") throw new Error("tab tidak ada");
  return [["NIS", "Nama", "Kelas"], ["17813", "GILANG ALVIANO PUTRA", "XI-4"]];
};
require(root + "_lib/siswa-sync").ambilSiswa = async () => ({
  sumber: "kesiswaan",
  list: [{ nis: "17813", nama: "GILANG ALVIANO PUTRA", kelas: "XI-4" }, { nis: "99999", nama: "BUKAN ANGGOTA", kelas: "X-1" }]
});
require(root + "admin-auth").verifyAdmin = () => ({ configured: true, ok: true }); // sesi admin sah
const handler = require(root + "absensi-students.js");
(async () => {
  let out;
  await handler({ query: {}, headers: {} }, { setHeader() {}, status() { return this; }, json(b) { out = b; } });
  assert.ok(out.success, out.message);
  assert.strictEqual(out.data.find((s) => s.nis === "17813").digital, true);
  assert.strictEqual(out.data.find((s) => s.nis === "99999").digital, false);
  console.log("absensi-students-digital ok");
})();
