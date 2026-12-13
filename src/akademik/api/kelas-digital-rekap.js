/*
==========================================================
SMANSASOO Academic Portal
API Route: /api/kelas-digital-rekap
==========================================================
Rekap kehadiran khusus siswa Kelas Digital (siswa terpilih lintas
kelas X dan XI), untuk guru pengampu. Hanya sesi admin/staf.

Anggota: tab "KELAS_DIGITAL" di spreadsheet absensi
(kolom A NIS, B Nama, C Kelas, D Catatan). Kalau tab belum ada atau
kosong, daftar anggota kosong (tidak ada daftar bawaan di repo).
Kehadiran: tab "ABSENSI" (A Tanggal, C NIS, F Mapel, G Jam Ke, H Status).

Query: dari=YYYY-MM-DD, sampai=YYYY-MM-DD, mapel=teks (opsional)

"Sesi" = kombinasi unik tanggal + mapel + jam ke- yang tercatat untuk
minimal satu siswa kelas digital pada rentang itu. Pemindaian QR hanya
mencatat "Hadir"; Izin/Sakit/Alfa baru terhitung bila diketik manual di
kolom Status. Sesi tanpa catatan siswa tertentu dihitung "Tidak tercatat".
==========================================================
*/

const { fetchSheetRows, cleanNIS } = require("./_lib/gsheet");
const { verifyAdmin } = require("../../kesiswaan/api/admin-auth");

function statusKunci(s) {
    const t = String(s || "").trim().toLowerCase();
    if (t.startsWith("hadir")) return "hadir";
    if (t.startsWith("izin")) return "izin";
    if (t.startsWith("sakit")) return "sakit";
    if (t.startsWith("alfa") || t.startsWith("alpa")) return "alfa";
    return "lainnya";
}

async function muatAnggota(spreadsheetId) {
    try {
        const rows = await fetchSheetRows("KELAS_DIGITAL", spreadsheetId);
        const list = [];
        for (let i = 1; i < rows.length; i++) {
            const nis = cleanNIS(rows[i][0]);
            const nama = String(rows[i][1] || "").trim();
            if (nis && nama) list.push({ nis, nama, kelas: String(rows[i][2] || "").trim() });
        }
        if (list.length) return { list, sumber: "tab KELAS_DIGITAL" };
    } catch (e) { /* tab belum ada atau tidak terbaca */ }
    // Tidak ada daftar bawaan di kode: data siswa tidak boleh ada di repo publik.
    return { list: [], sumber: "tab KELAS_DIGITAL belum diisi" };
}

function rekap(anggota, absensiRows, dari, sampai, mapelFilter) {
    const byNis = new Map(anggota.map((a) => [a.nis, a]));
    const sesiSet = new Set();
    const catatan = new Map(); // nis -> Map(sesiKey -> status)

    for (let i = 1; i < absensiRows.length; i++) {
        const row = absensiRows[i];
        const nis = cleanNIS(row[2]);
        if (!byNis.has(nis)) continue;
        const tanggal = String(row[0] || "").trim();
        const mapel = String(row[5] || "").trim();
        const jamKe = String(row[6] || "").trim();
        if (dari && tanggal < dari) continue;
        if (sampai && tanggal > sampai) continue;
        if (mapelFilter && !mapel.toLowerCase().includes(mapelFilter.toLowerCase())) continue;
        const kunci = `${tanggal}|${mapel}|${jamKe}`;
        sesiSet.add(kunci);
        if (!catatan.has(nis)) catatan.set(nis, new Map());
        if (!catatan.get(nis).has(kunci)) catatan.get(nis).set(kunci, statusKunci(row[7]));
    }

    const totalSesi = sesiSet.size;
    const siswa = anggota.map((a) => {
        const c = { hadir: 0, izin: 0, sakit: 0, alfa: 0, lainnya: 0 };
        const m = catatan.get(a.nis) || new Map();
        m.forEach((st) => { c[st]++; });
        const tercatat = m.size;
        return {
            nis: a.nis, nama: a.nama, kelas: a.kelas,
            hadir: c.hadir, izin: c.izin, sakit: c.sakit, alfa: c.alfa, lainnya: c.lainnya,
            tidakTercatat: Math.max(totalSesi - tercatat, 0),
            persenHadir: totalSesi ? Math.round((c.hadir / totalSesi) * 100) : null
        };
    }).sort((x, y) => x.kelas.localeCompare(y.kelas, "id", { numeric: true }) || x.nama.localeCompare(y.nama, "id"));

    return { totalSesi, siswa };
}

module.exports = async (req, res) => {
    res.setHeader("Cache-Control", "no-store");

    const auth = verifyAdmin(req, ["komisi", "digital-kelas"]);
    if (!auth.configured) {
        res.status(503).json({ success: false, configured: false, message: "Autentikasi admin belum dikonfigurasi.", data: null });
        return;
    }
    if (!auth.ok) {
        res.status(401).json({ success: false, configured: true, message: "Sesi admin tidak valid, silakan login ulang.", data: null });
        return;
    }

    const isAdmin = auth.roles.includes("komisi");
    const allowedClasses = [...new Set((auth.kelas || []).map((value) => String(value || "").trim().toUpperCase()).filter(Boolean))];
    if (!isAdmin && (!auth.roles.includes("digital-kelas") || !allowedClasses.length)) {
        res.status(403).json({ success: false, configured: true, message: "Akun Trainer belum memiliki penugasan kelas Digital Kelas.", data: null });
        return;
    }

    const spreadsheetId = process.env.GOOGLE_SHEET_ID_ABSENSI;
    if (!spreadsheetId) {
        res.status(200).json({ success: false, configured: false, message: "GOOGLE_SHEET_ID_ABSENSI belum diatur di Environment Variable Vercel.", data: null });
        return;
    }

    const tgl = (v) => { const s = String(v || "").trim(); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : ""; };
    const dari = tgl(req.query.dari);
    const sampai = tgl(req.query.sampai);
    const mapel = String(req.query.mapel || "").trim();
    const kelasFilter = String(req.query.kelas || "").trim().toUpperCase();
    if (kelasFilter && !isAdmin && !allowedClasses.includes(kelasFilter)) {
        res.status(403).json({ success: false, configured: true, message: "Trainer tidak memiliki akses ke kelas yang diminta.", data: null });
        return;
    }

    try {
        const [{ list, sumber }, absensiRows] = await Promise.all([
            muatAnggota(spreadsheetId),
            fetchSheetRows("ABSENSI", spreadsheetId)
        ]);
        const scopedMembers = isAdmin ? list : list.filter((student) => allowedClasses.includes(String(student.kelas || "").trim().toUpperCase()));
        const selectedMembers = kelasFilter ? scopedMembers.filter((student) => String(student.kelas || "").trim().toUpperCase() === kelasFilter) : scopedMembers;
        const { totalSesi, siswa } = rekap(selectedMembers, absensiRows, dari, sampai, mapel);
        res.status(200).json({
            success: true,
            configured: true,
            message: `Rekap ${siswa.length} siswa kelas digital, ${totalSesi} sesi.`,
            data: { filters: { dari, sampai, mapel, kelas: kelasFilter }, role: isAdmin ? "admin" : "trainer", allowedClasses: isAdmin ? [] : allowedClasses, kelasList: [...new Set(selectedMembers.map((student) => String(student.kelas || "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, "id", { numeric: true })), sumberAnggota: sumber, totalSiswa: siswa.length, totalSesi, siswa }
        });
    } catch (err) {
        res.status(500).json({ success: false, configured: true, message: err.message || "Terjadi kesalahan pada server.", data: null });
    }
};

module.exports._muatAnggota = muatAnggota;
module.exports._rekap = rekap;
module.exports._statusKunci = statusKunci;
