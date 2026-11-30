/*
==========================================================
GET /api/cek-poin?kode=<isi QR bertanda tangan pada kartu siswa>
Akses publik hanya melalui QR bertanda tangan; NIS tidak boleh dipakai untuk mengambil riwayat publik.
==========================================================
*/
const K = require("./_lib/kesiswaan");
const sheets = require("./_lib/sheets");
const QR = require("./_lib/h/qr");

module.exports = async (req, res) => {

    res.setHeader("Cache-Control", "no-store");

    if (req.method !== "GET") {
        res.setHeader("Allow", "GET");
        return res.status(405).json({ success: false, message: "Metode tidak diizinkan." });
    }

    const kode = String((req.query && req.query.kode) || "");
    if (!kode) {
        return res.status(400).json({
            success: false,
            code: "QR_REQUIRED",
            message: "Untuk menjaga privasi siswa, pencarian publik dengan NIS tidak tersedia. Gunakan QR bertanda tangan pada kartu siswa."
        });
    }
    const key = QR.urai(kode);
    if (!key) {
        return res.status(422).json({ success: false, message: "QR tidak dikenali. Pastikan yang dipindai adalah QR terbaru pada kartu siswa SMAN 1 Sooko." });
    }

    try {
        const [violations, siswa] = await Promise.all([K.loadPelanggaran(), K.loadSiswa()]);

        const found = siswa.find((s) => s.nis === key);

        if (!found) {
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
