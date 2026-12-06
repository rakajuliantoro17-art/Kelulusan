/*
==========================================================
GET /api/cek-poin?nis=<NIS>&nisn=<NISN>   (siswa/orang tua)
GET /api/cek-poin?kode=<isi QR kartu siswa>  (QR bertanda tangan)
GET /api/cek-poin?nis=<NIS>                  (hanya staf yang login;
                                              publik hanya selama masa transisi)

Env CEKPOIN_NIS_SAJA_OFF=1 menolak NIS saja untuk publik. Selama belum
diatur, NIS saja tetap diterima seperti semula (masa transisi).
Percobaan NISN salah dibatasi per IP dan per NIS.
==========================================================
*/
const crypto = require("crypto");
const K = require("./_lib/kesiswaan");
const sheets = require("./_lib/sheets");
const QR = require("./_lib/h/qr");
const { verifyAdmin } = require("./admin-auth");

const GAGAL_MAKS_IP = 8, GAGAL_MAKS_NIS = 10, GAGAL_JENDELA_MS = 10 * 60 * 1000;
const gagal = new Map();

function ipDari(req) {
    return String((req.headers && (req.headers["x-forwarded-for"] || req.headers["x-real-ip"])) || "").split(",")[0].trim() || "?";
}
function hitung(kunci) {
    const e = gagal.get(kunci);
    if (!e || Date.now() - e.t > GAGAL_JENDELA_MS) return 0;
    return e.n;
}
function catat(kunci) {
    const e = gagal.get(kunci);
    if (!e || Date.now() - e.t > GAGAL_JENDELA_MS) gagal.set(kunci, { n: 1, t: Date.now() });
    else e.n += 1;
    if (gagal.size > 5000) gagal.clear();
}
function samaNisn(a, b) {
    const x = crypto.createHash("sha256").update(String(a)).digest();
    const y = crypto.createHash("sha256").update(String(b)).digest();
    return crypto.timingSafeEqual(x, y);
}
function nisSajaDitutup() { return process.env.CEKPOIN_NIS_SAJA_OFF === "1"; }
function staf(req) {
    try { return !!verifyAdmin(req, ["komisi", "kesiswaan"]).ok; } catch (e) { return false; }
}

module.exports = async (req, res) => {

    res.setHeader("Cache-Control", "no-store");

    if (req.method !== "GET") {
        res.setHeader("Allow", "GET");
        return res.status(405).json({ success: false, message: "Metode tidak diizinkan." });
    }

    let key;
    let perluNisn = false;
    const nisnInput = String(req.query.nisn || "").replace(/\D/g, "");
    if (req.query.kode) {                       // dari pindai QR kartu: tanda tangan diperiksa, lalu sama seperti NIS
        key = QR.urai(req.query.kode);
        if (!key) return res.status(422).json({ success: false, message: "QR tidak dikenali. Pastikan yang dipindai adalah QR pada kartu siswa SMAN 1 Sooko." });
    } else {
        key = K.cleanNIS(req.query.nis);
        if (staf(req)) {
            perluNisn = false;                  // staf Kesiswaan yang login: NIS saja
        } else if (nisnInput) {
            perluNisn = true;                   // NIS + NISN
        } else if (nisSajaDitutup()) {
            return res.status(400).json({ success: false, code: "nisn_required", message: "Masukkan NIS dan NISN, atau pindai QR pada kartu siswa." });
        }
    }

    if (key.length < 4) {
        return res.status(400).json({ success: false, message: "Masukkan NIS minimal 4 digit." });
    }

    const kunciIp = "ip:" + ipDari(req), kunciNis = "nis:" + key;
    if (perluNisn && (hitung(kunciIp) >= GAGAL_MAKS_IP || hitung(kunciNis) >= GAGAL_MAKS_NIS)) {
        return res.status(429).json({ success: false, message: "Terlalu banyak percobaan. Coba lagi dalam 10 menit." });
    }

    try {
        const [violations, siswa] = await Promise.all([K.loadPelanggaran(), K.loadSiswa()]);

        const found = siswa.find((s) => s.nis === key);

        if (perluNisn) {
            const cocok = found && found.nisn && samaNisn(found.nisn, nisnInput);
            if (!cocok) {
                catat(kunciIp); catat(kunciNis);
                const tanpaNisn = found && !found.nisn;
                return res.status(tanpaNisn ? 403 : 404).json({
                    success: false,
                    message: tanpaNisn
                        ? "NISN siswa ini belum tercatat. Pindai QR pada kartu siswa atau hubungi wali kelas."
                        : "NIS atau NISN tidak cocok."
                });
            }
        } else if (!found) {
            return res.status(404).json({ success: false, message: "Data siswa tidak ditemukan." });
        }

        const ay = K.periodRange("tahun", K.todayWIB());
        const riwayat = violations
            .filter((v) => v.nis === found.nis && v.tanggal >= ay.from && v.tanggal <= ay.to)
            .sort((a, b) => (a.tanggal < b.tanggal ? 1 : -1));

        const total = riwayat.reduce((s, v) => s + v.poin, 0);

        return res.status(200).json({
            success: true,
            mode: sheets.mode(),
            data: {
                nama: found.nama,
                nis: found.nis,
                kelas: found.kelas,
                periode: ay.label,
                totalPoin: total,
                tingkat: K.tingkatFor(total),
                riwayat: riwayat.map((v) => ({
                    tanggal: v.tanggal, jenis: v.jenis, kategori: v.kategori, poin: v.poin, sanksi: v.sanksi
                }))
            }
        });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message || "Terjadi kesalahan pada server." });
    }
};
