/*
Rekap Kelas Digital: ambil /api/kelas-digital-rekap, tampilkan ringkasan + tabel per siswa,
export CSV dan cetak. Data dari server berisi nama siswa, jadi semua teks di-escape.
*/
(function () {

    const $ = (id) => document.getElementById(id);
    const dari = $("kdDari"), sampai = $("kdSampai"), mapel = $("kdMapel"), kelas = $("kdKelas");
    const roleInfo = $("kdRoleInfo");
    const statusEl = $("kdStatus"), summaryEl = $("kdSummary"), tableEl = $("kdTableWrap"), catatanEl = $("kdCatatan");
    let siswa = [];

    const esc = (v) => String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    const pad = (n) => String(n).padStart(2, "0");
    const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

    function setStatus(msg, err) {
        statusEl.innerHTML = !msg ? "" : err ? `<div class="error-card">${esc(msg)}</div>` : `<p style="color:var(--text-muted);font-size:0.85rem;">${esc(msg)}</p>`;
    }

    function render(data) {
        summaryEl.innerHTML = [
            ["Siswa Kelas Digital", data.totalSiswa],
            ["Total Sesi Tercatat", data.totalSesi]
        ].map(([l, v]) => `<div class="absensi-rekap-stat"><span>${l}</span><strong>${esc(v)}</strong></div>`).join("");

        if (!siswa.length) { tableEl.innerHTML = `<p class="absensi-rekap-empty">Belum ada siswa kelas digital.</p>`; return; }

        tableEl.innerHTML = `<div class="absensi-rekap-table-wrap"><table class="absensi-rekap-table">
            <thead><tr><th>No</th><th>Nama</th><th>Kelas</th><th>NIS</th><th>Hadir</th><th>Izin</th><th>Sakit</th><th>Alfa</th><th>Tidak tercatat</th><th>% Hadir</th></tr></thead>
            <tbody>${siswa.map((s, i) => `<tr><td>${i + 1}</td><td>${esc(s.nama)}</td><td>${esc(s.kelas)}</td><td>${esc(s.nis)}</td>
              <td>${s.hadir}</td><td>${s.izin}</td><td>${s.sakit}</td><td>${s.alfa}</td><td>${s.tidakTercatat}</td>
              <td>${s.persenHadir === null ? "-" : s.persenHadir + "%"}</td></tr>`).join("")}</tbody></table></div>`;

        catatanEl.textContent = `Sumber daftar siswa: ${data.sumberAnggota}. Pemindaian QR hanya mencatat "Hadir"; Izin/Sakit/Alfa terhitung bila diisi manual di kolom Status sheet ABSENSI. "Tidak tercatat" = sesi tanpa catatan untuk siswa itu.`;
    }

    async function load() {
        setStatus("Memuat data...", false);
        const p = new URLSearchParams({ dari: dari.value || "", sampai: sampai.value || "", mapel: mapel.value || "", kelas: kelas ? kelas.value : "" });
        try {
            const token = window.AdminAuth && typeof window.AdminAuth.getToken === "function" ? window.AdminAuth.getToken() : "";
            if (!token) { setStatus("Sesi Kelas Digital tidak ditemukan. Silakan masuk kembali melalui halaman autentikasi.", true); return; }
            const r = await fetch(`/api/kelas-digital-rekap?${p.toString()}`, { cache: "no-store", headers: { Authorization: "Bearer " + token } });
            const res = await r.json();
            if (!res.success) { setStatus(res.message || "Gagal memuat rekap.", true); return; }
            setStatus("", false);
            siswa = res.data.siswa || [];
            if (roleInfo) roleInfo.textContent = res.data.role === "admin" ? "Mode Admin · akses seluruh kelas dan rekap peserta." : "Mode Trainer · akses dibatasi pada kelas penugasan: " + (res.data.allowedClasses || []).join(", ");
            if (kelas && Array.isArray(res.data.kelasList)) {
                const selected = kelas.value;
                kelas.innerHTML = `<option value="">Semua kelas yang dapat diakses</option>` + res.data.kelasList.map((name) => `<option value="${esc(name)}">${esc(name)}</option>`).join("");
                if (res.data.kelasList.includes(selected)) kelas.value = selected;
            }
            render(res.data);
        } catch (e) { setStatus("Gagal memuat rekap: " + e.message, true); }
    }

    function exportCSV() {
        if (!siswa.length) { alert("Tidak ada data untuk diekspor."); return; }
        const head = ["Nama", "Kelas", "NIS", "Hadir", "Izin", "Sakit", "Alfa", "Tidak tercatat", "% Hadir"];
        // Awalan ' mencegah rumus di Excel/Sheets bila nama diawali = + - @
        const safe = (c) => { const t = String(c); return /^[=+\-@]/.test(t) ? "'" + t : t; };
        const rows = siswa.map((s) => [s.nama, s.kelas, s.nis, s.hadir, s.izin, s.sakit, s.alfa, s.tidakTercatat, s.persenHadir === null ? "" : s.persenHadir]);
        const csv = [head, ...rows].map((r) => r.map((c) => `"${safe(c).replace(/"/g, '""')}"`).join(",")).join("\n");
        const a = document.createElement("a");
        a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
        a.download = `rekap-kelas-digital-${dari.value || "awal"}_${sampai.value || "kini"}.csv`;
        document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(a.href);
    }

    function init() {
        const now = new Date();
        if (!sampai.value) sampai.value = iso(now);
        if (!dari.value) dari.value = iso(new Date(now.getFullYear(), now.getMonth(), 1));
        $("kdApplyBtn").addEventListener("click", load);
        if (kelas) kelas.addEventListener("change", load);
        $("kdExportBtn").addEventListener("click", exportCSV);
        $("kdPrintBtn").addEventListener("click", () => window.print());
        document.querySelectorAll("[data-kd-tab]").forEach((button) => button.addEventListener("click", () => {
            const selected = button.getAttribute("data-kd-tab");
            document.querySelectorAll("[data-kd-tab]").forEach((item) => {
                const active = item === button;
                item.classList.toggle("is-active", active);
                item.setAttribute("aria-selected", active ? "true" : "false");
            });
            const showRekap = selected === "rekap";
            ["kdPanelRekap", "kdPanelRekapData"].forEach((id) => { const panel = $(id); if (panel) panel.hidden = !showRekap; });
            const logbook = $("kdPanelLogbook");
            if (logbook) logbook.hidden = showRekap;
        }));
        load();
    }

    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
