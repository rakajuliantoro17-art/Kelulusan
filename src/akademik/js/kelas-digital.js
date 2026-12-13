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


    const logApi = "/api/akademik?op=digital-skill-logbook";
    const logNotice = $("kdLogbookNotice");
    const logForm = $("kdLogbookForm");
    const logList = $("kdLogbookList");
    let logbookReady = false;

    function logToken() {
        return window.AdminAuth && typeof window.AdminAuth.getToken === "function" ? window.AdminAuth.getToken() : "";
    }

    function setLogNotice(title, message, error) {
        if (!logNotice) return;
        logNotice.classList.toggle("is-error", !!error);
        logNotice.innerHTML = "<strong>" + esc(title) + "</strong><span>" + esc(message) + "</span>";
    }

    function setLogFormEnabled(enabled) {
        if (!logForm) return;
        logForm.querySelectorAll("input,select,textarea,button").forEach((el) => { el.disabled = !enabled; });
        logbookReady = enabled;
    }

    function renderLogbook(rows) {
        if (!logList) return;
        if (!rows.length) {
            logList.innerHTML = '<p class="kd-logbook-empty">Belum ada logbook yang tercatat.</p>';
            return;
        }
        logList.innerHTML = '<div class="kd-logbook-list-head"><h3>Riwayat Logbook</h3><span>' + rows.length + ' catatan terbaru</span></div>' +
            rows.map((row) => '<article class="kd-log-entry"><div class="kd-log-entry-top"><div><span class="kd-log-entry-date">' + esc(row.meeting_date) + '</span><h4>' + esc(row.topic) + '</h4></div><span class="kd-log-entry-class">' + esc(row.class_name) + ' · Pertemuan ' + esc(row.meeting_no) + '</span></div>' +
            '<p class="kd-log-entry-meta">Trainer: ' + esc(row.trainer_name) + ' · Hadir: ' + esc(row.attendance_count) + '</p>' +
            (row.learning_objectives ? '<p><b>Tujuan:</b> ' + esc(row.learning_objectives) + '</p>' : '') +
            (row.activities ? '<p><b>Aktivitas:</b> ' + esc(row.activities) + '</p>' : '') +
            (row.outcomes ? '<p><b>Hasil:</b> ' + esc(row.outcomes) + '</p>' : '') +
            (row.obstacles ? '<p><b>Kendala:</b> ' + esc(row.obstacles) + '</p>' : '') +
            (row.follow_up ? '<p><b>Tindak lanjut:</b> ' + esc(row.follow_up) + '</p>' : '') +
            (row.attachment_url ? '<a class="kd-log-attachment" href="' + esc(row.attachment_url) + '" target="_blank" rel="noopener noreferrer">' + esc(row.attachment_name || "Buka lampiran") + '</a>' : '') +
            '</article>').join("");
    }

    async function loadLogbook() {
        const token = logToken();
        if (!token) {
            setLogFormEnabled(false);
            setLogNotice("Sesi tidak ditemukan", "Silakan login ulang untuk mengakses logbook.", true);
            return;
        }
        setLogNotice("Memeriksa penyimpanan…", "Menghubungkan halaman dengan database logbook.");
        try {
            const logParams = new URLSearchParams();
            const filterClass = $("kdLogFilterClass");
            const filterFrom = $("kdLogFilterFrom");
            const filterTo = $("kdLogFilterTo");
            if (filterClass && filterClass.value) logParams.set("kelas", filterClass.value);
            if (filterFrom && filterFrom.value) logParams.set("dari", filterFrom.value);
            if (filterTo && filterTo.value) logParams.set("sampai", filterTo.value);
            const response = await fetch(logApi + (logParams.toString() ? "?" + logParams.toString() : ""), { cache: "no-store", headers: { Authorization: "Bearer " + token } });
            const result = await response.json();
            if (!response.ok || !result.success) {
                setLogFormEnabled(false);
                const message = result.message || "Layanan logbook belum siap.";
                setLogNotice("Logbook belum dapat digunakan", message, true);
                if (logList) logList.innerHTML = "";
                return;
            }
            const classSelect = $("kdLogClass");
            let classNames = result.role === "admin" ? [] : (result.allowedClasses || []);
            if (result.role === "admin") {
                try {
                    const roster = await fetch("/api/kelas-digital-rekap", { cache: "no-store", headers: { Authorization: "Bearer " + token } });
                    const rosterResult = await roster.json();
                    if (rosterResult.success) classNames = rosterResult.data.kelasList || [];
                } catch (_) { /* Keep the class list empty; do not guess class names. */ }
            }
            classNames = [...new Set(classNames.map((value) => String(value || "").trim()).filter(Boolean))];
            classSelect.innerHTML = '<option value="">Pilih kelas</option>' + classNames.map((name) => '<option value="' + esc(name) + '">' + esc(name) + '</option>').join("");
            const filterSelect = $("kdLogFilterClass");
            if (filterSelect) {
                const previous = filterSelect.value;
                filterSelect.innerHTML = '<option value="">Semua kelas</option>' + classNames.map((name) => '<option value="' + esc(name) + '">' + esc(name) + '</option>').join("");
                if (classNames.includes(previous)) filterSelect.value = previous;
            }
            if (!classNames.length) {
                setLogFormEnabled(false);
                setLogNotice("Kelas belum tersedia", "Periksa penugasan kelas Trainer atau daftar peserta Kelas Digital untuk akun Admin.", true);
                renderLogbook(result.data || []);
                return;
            }
            setLogFormEnabled(true);
            const dateField = $("kdLogDate");
            if (!dateField.value) dateField.value = iso(new Date());
            setLogNotice("Penyimpanan terhubung", result.role === "admin" ? "Mode Admin: dapat melihat seluruh logbook dan membuat catatan untuk kelas terdaftar." : "Mode Trainer: akses dibatasi pada " + classNames.join(", ") + ".", false);
            renderLogbook(result.data || []);
        } catch (error) {
            setLogFormEnabled(false);
            setLogNotice("Koneksi logbook gagal", error.message || "Tidak dapat menghubungi server.", true);
        }
    }

    function readFileAsBase64(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || "").split(",")[1] || "");
            reader.onerror = () => reject(new Error("File tidak dapat dibaca."));
            reader.readAsDataURL(file);
        });
    }

    async function submitLogbook(event) {
        event.preventDefault();
        if (!logbookReady) return;
        const submit = $("kdLogSubmit");
        submit.disabled = true;
        submit.textContent = "Menyimpan…";
        try {
            const file = $("kdLogFile").files[0];
            let attachment;
            if (file) {
                if (file.size > 3 * 1024 * 1024) throw new Error("Ukuran lampiran maksimal 3 MB.");
                attachment = { file_name: file.name, mime_type: file.type, base64: await readFileAsBase64(file) };
            }
            const payload = {
                meeting_date: $("kdLogDate").value,
                class_name: $("kdLogClass").value,
                meeting_no: $("kdLogMeeting").value,
                attendance_count: $("kdLogAttendance").value,
                topic: $("kdLogTopic").value,
                learning_objectives: $("kdLogObjectives").value,
                activities: $("kdLogActivities").value,
                outcomes: $("kdLogOutcomes").value,
                obstacles: $("kdLogObstacles").value,
                follow_up: $("kdLogFollowUp").value,
                attachment
            };
            const response = await fetch(logApi, {
                method: "POST",
                headers: { "Content-Type": "application/json", Authorization: "Bearer " + logToken() },
                body: JSON.stringify(payload)
            });
            const result = await response.json();
            if (!response.ok || !result.success) throw new Error(result.message || "Logbook gagal disimpan.");
            logForm.reset();
            $("kdLogDate").value = iso(new Date());
            $("kdLogMeeting").value = "1";
            $("kdLogAttendance").value = "0";
            setLogNotice("Logbook berhasil disimpan", "Catatan kegiatan tersimpan permanen dan lampiran disimpan secara privat.", false);
            await loadLogbook();
        } catch (error) {
            setLogNotice("Logbook gagal disimpan", error.message || "Periksa data dan coba kembali.", true);
        } finally {
            submit.disabled = !logbookReady;
            submit.textContent = "Simpan Logbook";
        }
    }

    function init() {
        const now = new Date();
        if (!sampai.value) sampai.value = iso(now);
        if (!dari.value) dari.value = iso(new Date(now.getFullYear(), now.getMonth(), 1));
        $("kdApplyBtn").addEventListener("click", load);
        if (kelas) kelas.addEventListener("change", load);
        $("kdExportBtn").addEventListener("click", exportCSV);
        $("kdPrintBtn").addEventListener("click", () => window.print());
        if (logForm) logForm.addEventListener("submit", submitLogbook);
        const logFilterApply = $("kdLogFilterApply");
        const logFilterReset = $("kdLogFilterReset");
        if (logFilterApply) logFilterApply.addEventListener("click", loadLogbook);
        if (logFilterReset) logFilterReset.addEventListener("click", () => {
            ["kdLogFilterClass", "kdLogFilterFrom", "kdLogFilterTo"].forEach((id) => { const field = $(id); if (field) field.value = ""; });
            loadLogbook();
        });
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
            if (!showRekap) loadLogbook();
        }));
        load();
        loadLogbook();
    }

    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
