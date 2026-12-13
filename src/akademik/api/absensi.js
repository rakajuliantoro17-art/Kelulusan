/*
==========================================================
SMANSASOO Academic Portal
API Route: /api/absensi
Version : 1.0.0
==========================================================
Dipanggil oleh pages/absensi-scan.html setiap kali kamera
berhasil membaca QR code seorang siswa. Mencatat satu baris
log kehadiran PER JAM PELAJARAN ke sheet "ABSENSI" di
spreadsheet khusus absensi (GOOGLE_SHEET_ID_ABSENSI).

Beda dengan endpoint lain di /api, endpoint ini MENULIS ke
Google Sheets (bukan cuma baca), jadi butuh Service Account
-- lihat komentar setup di api/_lib/gsheet-write.js.

Skema sheet "STUDENTS" (baca saja, baris 1 = header):
  A: NIS | B: Nama | C: Kelas

Skema sheet "ABSENSI" (ditulis otomatis, baris 1 = header
HARUS dibuat manual sekali oleh staf sebelum dipakai):
  A: Tanggal | B: Waktu | C: NIS | D: Nama | E: Kelas
  F: Mapel | G: Jam Ke | H: Status

Body request (POST, JSON):
  { "nis": "12345", "mapel": "Matematika", "jamKe": "3" }

Response:
  { success, status: "recorded" | "duplicate" | "not_found",
    message, data: { nama, kelas } }
==========================================================
*/

const { fetchSheetRows, cleanNIS } = require("./_lib/gsheet");
const { appendRow } = require("./_lib/gsheet-write");
const { verifyAdmin } = require("./admin-auth");
const { verifyAdmin: verifyKesiswaan } = require("../../kesiswaan/api/admin-auth");
const { _muatAnggota: muatAnggotaDigital } = require("./kelas-digital-rekap");
const { ambilSiswa, uraiKode } = require("./_lib/siswa-sync");

function kelasKunci(v) {
    return String(v || "").trim().toUpperCase();
}

const SHEET_STUDENTS = "STUDENTS";
const SHEET_ABSENSI = "ABSENSI";

function todayPartsJakarta() {

    const now = new Date();

    const tanggal = now.toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }); // YYYY-MM-DD

    const waktu = now.toLocaleTimeString("id-ID", {
        timeZone: "Asia/Jakarta",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit"
    });

    return { tanggal, waktu };

}

function readBody(req) {

    if (req.body && typeof req.body === "object") return req.body;

    if (typeof req.body === "string" && req.body.trim()) {

        try {
            return JSON.parse(req.body);
        } catch {
            return {};
        }

    }

    return {};

}

module.exports = async (req, res) => {

    res.setHeader("Cache-Control", "no-store");

    if (req.method !== "POST") {
        res.setHeader("Allow", "POST");
        res.status(405).json({ success: false, message: "Method tidak didukung, gunakan POST." });
        return;
    }

    // Penulisan absensi: (1) admin env (akses penuh) atau (2) Trainer Digital Kelas,
    // akun per-guru seperti wali kelas, yang hanya boleh mencatat siswa Kelas Digital
    // pada kelas penugasannya (kolom Kelas di tab Pengguna).
    let auth = verifyAdmin(req);
    let trainerKelas = null;

    if (!auth.configured) {
        res.status(503).json({ success: false, status: "not_configured", message: "Autentikasi admin belum dikonfigurasi." });
        return;
    }

    if (!auth.ok) {
        const t = verifyKesiswaan(req, "digital-kelas");
        if (t.ok) {
            trainerKelas = [...new Set((t.kelas || []).map(kelasKunci).filter(Boolean))];
            if (!trainerKelas.length) {
                res.status(403).json({ success: false, status: "forbidden", message: "Akun Trainer belum memiliki penugasan kelas Digital Kelas." });
                return;
            }
            auth = t;
        }
    }

    if (!auth.ok) {
        res.status(401).json({ success: false, status: "unauthorized", message: "Sesi tidak valid, silakan login ulang." });
        return;
    }

    const spreadsheetId = process.env.GOOGLE_SHEET_ID_ABSENSI;

    if (!spreadsheetId) {
        res.status(200).json({
            success: false,
            status: "not_configured",
            message: "GOOGLE_SHEET_ID_ABSENSI belum diatur di Environment Variable Vercel."
        });
        return;
    }

    const body = readBody(req);

    // Kartu Kesiswaan: "kode" bertanda tangan (SSK1.<NIS>.<tanda>). QR lama (hanya NIS) tetap diterima.
    const kodeMentah = String(body.kode || "").trim();
    let nis = "";

    if (kodeMentah) {
        nis = uraiKode(kodeMentah) || "";
        if (!nis) {
            res.status(200).json({ success: false, status: "invalid", message: "QR tidak dikenali atau bukan kartu siswa SMAN 1 Sooko." });
            return;
        }
        nis = cleanNIS(nis);
    } else {
        nis = cleanNIS(body.nis);
    }
    const mapel = String(body.mapel || "").trim();
    const jamKe = String(body.jamKe || "").trim();

    if (!nis) {
        res.status(400).json({ success: false, status: "invalid", message: "QR tidak valid / NIS kosong." });
        return;
    }

    if (!mapel || !jamKe) {
        res.status(400).json({ success: false, status: "invalid", message: "Sesi (mapel & jam ke-) belum dipilih." });
        return;
    }

    try {

        // 1) Cari siswa: utama dari Data_Siswa Kesiswaan (ada foto), cadangan sheet STUDENTS.
        const { list } = await ambilSiswa(spreadsheetId);

        if (trainerKelas) {
            const { list: anggota } = await muatAnggotaDigital(spreadsheetId);
            const anggotaIni = anggota.find((a) => cleanNIS(a.nis) === nis);
            if (!anggotaIni || !trainerKelas.includes(kelasKunci(anggotaIni.kelas))) {
                res.status(200).json({
                    success: false,
                    status: "forbidden",
                    message: "Siswa ini bukan peserta Kelas Digital pada kelas penugasan Anda."
                });
                return;
            }
        }

        const found = list.find((x) => cleanNIS(x.nis) === nis);
        const student = found ? { nis, nama: found.nama, kelas: found.kelas, foto: found.foto || "" } : null;

        if (!student) {
            res.status(200).json({
                success: false,
                status: "not_found",
                message: "NIS tidak terdaftar di data siswa."
            });
            return;
        }

        const { tanggal, waktu } = todayPartsJakarta();

        // 2) Cek duplikat: NIS yang sama, tanggal + mapel + jam ke
        //    yang sama, supaya satu siswa tidak tercatat dobel
        //    dalam satu sesi jam pelajaran.
        const absensiRows = await fetchSheetRows(SHEET_ABSENSI, spreadsheetId);

        const isDuplicate = absensiRows.slice(1).some((row) => {

            const rowTanggal = String(row[0] || "").trim();
            const rowNIS = cleanNIS(row[2]);
            const rowMapel = String(row[5] || "").trim();
            const rowJamKe = String(row[6] || "").trim();

            return rowTanggal === tanggal
                && rowNIS === nis
                && rowMapel.toLowerCase() === mapel.toLowerCase()
                && rowJamKe === jamKe;

        });

        if (isDuplicate) {
            res.status(200).json({
                success: true,
                status: "duplicate",
                message: `${student.nama} sudah tercatat hadir untuk sesi ini.`,
                data: { nis: student.nis, nama: student.nama, kelas: student.kelas, foto: student.foto }
            });
            return;
        }

        // 3) Tulis baris baru.
        await appendRow(spreadsheetId, SHEET_ABSENSI, [
            tanggal,
            waktu,
            student.nis,
            student.nama,
            student.kelas,
            mapel,
            jamKe,
            "Hadir"
        ]);

        res.status(200).json({
            success: true,
            status: "recorded",
            message: `${student.nama} berhasil dicatat hadir.`,
            data: { nis: student.nis, nama: student.nama, kelas: student.kelas, foto: student.foto }
        });

    } catch (err) {

        res.status(500).json({
            success: false,
            status: "error",
            message: err.message || "Terjadi kesalahan pada server."
        });

    }

};
