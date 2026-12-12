/*
==========================================================
SMANSASOO Academic Portal
Absensi Admin (Generate QR) Script
Version : 1.2.0
==========================================================
Ambil daftar siswa dari /api/absensi-students, lalu generate
QR code per siswa di browser memakai library "qrcode"
(window.QRCode). Isi QR adalah JSON kecil bertanda khusus
supaya QR acak lain tidak diterima oleh
pages/absensi-scan.html:

  {"t":"SMANSASOO-ABSEN","nis":"<NIS>"}

CHANGELOG (v1.2.0):
- Tombol Cetak sekarang TIDAK mencetak tampilan layar. Yang
  dicetak adalah lembar kartu absen (format kartu pelajar,
  85,6 x 54 mm landscape, 10 kartu per lembar A4) sama dengan
  kartu pelajar menu wali kelas Kesiswaan: kop sekolah, foto,
  nama, kelas, NIS, dan QR code. Hanya siswa
  yang sedang tampil (hasil pencarian) yang dicetak, jadi
  ketik mis. "X 1" di kolom cari untuk mencetak satu kelas.
- QR untuk cetak dibuat beresolusi tinggi (512 px) agar tajam
  di kertas; QR di layar tetap kecil supaya ringan.
- Lembar cetak dibuat sesaat sebelum print dan dihapus lagi
  setelahnya (tidak membebani halaman).

CHANGELOG (v1.1.0):
- Library QR dijamin tersedia: kalau window.QRCode.toCanvas
  tidak ada (CDN gagal / library lain yang dimuat), otomatis
  memuat salinan lokal /js/vendor/qrcode.min.js.
- Semua kegagalan tampil jelas di #absensiAdminStatus.
- Kartu di layar dirender bertahap (per 40).
==========================================================
*/

(function () {

    const QR_FALLBACK_SRC = "/akademik/js/vendor/qrcode.min.js";
    const LOGO_SRC = "/assets/shared/logos/sman1-sooko.png";
    const LOGO_JATIM_SRC = "/assets/kesiswaan/logos/jatim-transparan.png";
    const BATCH_SIZE = 40;
    const CARDS_PER_PAGE = 10;          // 2 x 5 di A4 (kartu landscape 85,6 x 54 mm)
    const PRINT_QR_SIZE = 512;          // px, tajam untuk cetak

    const grid = document.getElementById("absensiAdminGrid");
    const status = document.getElementById("absensiAdminStatus");
    const countLabel = document.getElementById("absensiAdminCount");
    const searchInput = document.getElementById("absensiAdminSearch");
    const printBtn = document.getElementById("absensiAdminPrintBtn");
    const printBtnLabel = printBtn ? printBtn.textContent : "";

    let allStudents = [];
    let hanyaDigital = false;
    let visibleStudents = [];
    let renderToken = 0;
    let rendering = false;
    let preparingPrint = false;

    function setStatus(message, type) {

        if (!status) return;

        status.textContent = "";

        if (!message) {
            status.style.display = "none";
            return;
        }

        const card = document.createElement("div");
        card.className = "error-card";
        card.textContent = message;

        status.appendChild(card);
        status.style.display = type === "error" ? "block" : "none";

    }

    function setCount(text) {

        if (countLabel) countLabel.textContent = text;

    }

    // Isi QR = kode kartu Kesiswaan (SSK2.<NIS>.<tanda>; SSK1 lama masih diterima selama masa transisi) sehingga satu kartu
    // dipakai di Kesiswaan dan Akademik. Kalau server tidak mengirim kode
    // (mis. cadangan lama), pakai format JSON lama.
    function qrPayload(student) {

        if (student && student.kode) return student.kode;

        return JSON.stringify({ t: "SMANSASOO-ABSEN", nis: String(student && student.nis) });

    }

    /* ==========================================
       LIBRARY QR
    ========================================== */

    function hasQr() {

        return !!(window.QRCode && typeof window.QRCode.toCanvas === "function");

    }

    function loadScript(src) {

        return new Promise((resolve, reject) => {

            const s = document.createElement("script");
            s.src = src;
            s.onload = resolve;
            s.onerror = () => reject(new Error("Gagal memuat " + src));
            document.head.appendChild(s);

        });

    }

    async function ensureQr() {

        if (hasQr()) return;

        console.warn("QRCode.toCanvas tidak tersedia dari CDN -- memakai salinan lokal.");

        await loadScript(QR_FALLBACK_SRC);

        if (!hasQr()) {
            throw new Error("Library QR tidak bisa dipakai (QRCode.toCanvas tidak ditemukan).");
        }

    }

    function drawQr(canvas, student) {

        return new Promise((resolve, reject) => {

            window.QRCode.toCanvas(canvas, qrPayload(student), { width: 220, margin: 1 }, (err) => {

                if (err) reject(err);
                else resolve();

            });

        });

    }

    /* ==========================================
       RENDER DI LAYAR
    ========================================== */

    function buildCard(student) {

        const card = document.createElement("div");
        card.className = "absensi-qr-card";

        if (student.foto) {

            const foto = document.createElement("img");
            foto.className = "absensi-qr-foto";
            foto.src = student.foto;
            foto.alt = "Foto " + student.nama;
            foto.loading = "lazy";
            foto.referrerPolicy = "no-referrer";
            foto.onerror = () => foto.remove();
            card.appendChild(foto);

        }

        const canvas = document.createElement("canvas");
        card.appendChild(canvas);

        const nama = document.createElement("h4");
        nama.textContent = student.nama;
        card.appendChild(nama);

        const kelas = document.createElement("p");
        kelas.textContent = student.kelas || "-";
        card.appendChild(kelas);

        const nis = document.createElement("p");
        nis.className = "absensi-qr-nis";
        nis.textContent = "NIS: " + student.nis;
        card.appendChild(nis);

        return { card, canvas };

    }

    function nextFrame() {

        return new Promise((resolve) => requestAnimationFrame(() => resolve()));

    }

    async function renderGrid(students) {

        if (!grid) return;

        const token = ++renderToken;

        grid.innerHTML = "";

        if (!students.length) {

            const p = document.createElement("p");
            p.style.cssText = "grid-column:1/-1;text-align:center;color:var(--text-muted);";
            p.textContent = "Tidak ada siswa yang cocok.";
            grid.appendChild(p);

            return;

        }

        rendering = true;

        if (printBtn) printBtn.disabled = true;

        let failed = 0;

        for (let i = 0; i < students.length; i += BATCH_SIZE) {

            // pencarian baru dimulai -> hentikan render lama
            if (token !== renderToken) return;

            const batch = students.slice(i, i + BATCH_SIZE);
            const jobs = [];

            batch.forEach((student) => {

                const { card, canvas } = buildCard(student);

                grid.appendChild(card);

                jobs.push(
                    drawQr(canvas, student).catch((err) => {

                        failed++;
                        console.warn("Gagal generate QR untuk", student.nis, err);

                    })
                );

            });

            await Promise.all(jobs);
            await nextFrame();

        }

        if (token !== renderToken) return;

        rendering = false;

        if (printBtn && !preparingPrint) printBtn.disabled = false;

        if (failed) {
            setStatus(failed + " QR gagal dibuat. Buka Console (F12) untuk detailnya.", "error");
        }

    }

    function applyFilter() {

        const keyword = (searchInput && searchInput.value || "").trim().toLowerCase();
        const dasar = hanyaDigital ? allStudents.filter((s) => s.digital) : allStudents;

        const filtered = !keyword
            ? dasar
            : dasar.filter((s) =>
                s.nama.toLowerCase().includes(keyword)
                || s.nis.toLowerCase().includes(keyword)
                || s.kelas.toLowerCase().includes(keyword)
            );

        visibleStudents = filtered;

        setCount(filtered.length + " dari " + allStudents.length + " siswa");

        return renderGrid(filtered);

    }

    /* ==========================================
       CETAK: KARTU PELAJAR (sama dengan menu wali kelas Kesiswaan)
       Ukuran CR80 landscape 85,6 x 54 mm, 2 x 5 per lembar A4.
       Isi: kop sekolah, foto, nama, kelas, NIS, QR (SSK2).
    ========================================== */

    const PRINT_STYLE_ID = "absensiPrintStyle";
    const PRINT_SHEET_ID = "absensiPrintSheet";

    const PRINT_CSS = `
        @page { size: A4 portrait; margin: 0; }

        #${PRINT_SHEET_ID} { display: none; }

        @media print {

            html, body { background: #fff !important; margin: 0 !important; padding: 0 !important; }

            body.printing-kartu > *:not(#${PRINT_SHEET_ID}) { display: none !important; }

            body.printing-kartu #${PRINT_SHEET_ID} { display: block; }

            #${PRINT_SHEET_ID},
            #${PRINT_SHEET_ID} * {
                -webkit-print-color-adjust: exact;
                print-color-adjust: exact;
                box-sizing: border-box;
            }

            #${PRINT_SHEET_ID} { font-family: "Plus Jakarta Sans", "Segoe UI", Roboto, Arial, sans-serif; color: #10223a; }

            #${PRINT_SHEET_ID} .k-page {
                width: 210mm;
                height: 297mm;
                padding: 12mm 16mm 0;
                display: grid;
                grid-template-columns: repeat(2, 85.6mm);
                grid-auto-rows: 54mm;
                gap: 4mm 4.8mm;
                align-content: start;
                break-after: page;
                page-break-after: always;
                overflow: hidden;
            }

            #${PRINT_SHEET_ID} .k-page:last-child { break-after: auto; page-break-after: auto; }

            #${PRINT_SHEET_ID} .k-card {
                display: flex;
                flex-direction: column;
                width: 85.6mm;
                height: 54mm;
                overflow: hidden;
                background: #fff;
                border: 0.2mm solid #c5d2e0;
                border-radius: 3mm;
                break-inside: avoid;
            }

            #${PRINT_SHEET_ID} .k-kop {
                display: flex;
                align-items: center;
                gap: 1.5mm;
                padding: 1.4mm 2.5mm;
                background: linear-gradient(100deg, #0b3a66, #0F4C81);
                color: #fff;
                border-bottom: 0.8mm solid #f5b301;
            }

            #${PRINT_SHEET_ID} .k-kop img { width: 7.5mm; height: 7.5mm; object-fit: contain; flex: none; }

            #${PRINT_SHEET_ID} .k-kop div { flex: 1; min-width: 0; text-align: center; line-height: 1.15; display: flex; flex-direction: column; }
            #${PRINT_SHEET_ID} .k-kop small { font-size: 4.6pt; letter-spacing: 0.02em; }
            #${PRINT_SHEET_ID} .k-kop strong { font-size: 7.6pt; letter-spacing: 0.03em; }

            #${PRINT_SHEET_ID} .k-body { flex: 1; display: flex; align-items: center; gap: 2.5mm; padding: 2mm 3mm; min-height: 0; }

            #${PRINT_SHEET_ID} .k-foto {
                width: 20mm; height: 26mm; flex: none; overflow: hidden;
                border-radius: 1.2mm; background: #e8eef5; border: 0.4mm solid #0F4C81;
                display: grid; place-items: center; font-size: 6pt; font-weight: 700; color: #7d8ea3;
            }
            #${PRINT_SHEET_ID} .k-foto img { width: 100%; height: 100%; object-fit: cover; display: block; }

            #${PRINT_SHEET_ID} .k-data { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 0.8mm; }
            #${PRINT_SHEET_ID} .k-label { font-size: 5.5pt; font-weight: 800; letter-spacing: 0.12em; color: #c98f00; }
            #${PRINT_SHEET_ID} .k-nama { font-size: 9.5pt; font-weight: 800; line-height: 1.15; color: #0b2a4a; overflow-wrap: anywhere; }
            #${PRINT_SHEET_ID} .k-nama.sm { font-size: 8.2pt; }
            #${PRINT_SHEET_ID} .k-nama.xs { font-size: 7pt; }
            #${PRINT_SHEET_ID} dl { display: grid; grid-template-columns: auto 1fr; gap: 0.3mm 2mm; margin: 0.5mm 0 0; font-size: 7.5pt; }
            #${PRINT_SHEET_ID} dt { color: #5b6f86; }
            #${PRINT_SHEET_ID} dd { margin: 0; font-weight: 700; }

            #${PRINT_SHEET_ID} .k-qr { width: 24mm; height: 24mm; flex: none; background: #fff; line-height: 0; }
            #${PRINT_SHEET_ID} .k-qr img { width: 100%; height: 100%; display: block; }

            #${PRINT_SHEET_ID} .k-foot { height: 1.6mm; background: linear-gradient(90deg, #0F4C81 70%, #f5b301 70%); }
        }
    `;

    function cleanupPrint() {

        document.body.classList.remove("printing-kartu");

        const sheet = document.getElementById(PRINT_SHEET_ID);
        const style = document.getElementById(PRINT_STYLE_ID);

        if (sheet) sheet.remove();
        if (style) style.remove();

        preparingPrint = false;

        if (printBtn) {
            printBtn.textContent = printBtnLabel;
            printBtn.disabled = rendering;
        }

    }

    function preloadLogo() {

        return new Promise((resolve) => {

            const img = new Image();

            img.onload = () => resolve(true);
            img.onerror = () => resolve(false);   // tanpa logo pun kartu tetap tercetak
            img.src = LOGO_SRC;

        });

    }

    function namaClass(nama) {

        if (nama.length > 30) return "xs";
        if (nama.length > 20) return "sm";

        return "";

    }

    function escHtml(v) {

        return String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

    }

    function buildPrintCard(student, dataUrl, hasLogo) {

        const card = document.createElement("div");
        card.className = "k-card";

        const foto = student.foto
            ? '<img src="' + escHtml(student.foto) + '" alt="" referrerpolicy="no-referrer" onerror="this.remove()">'
            : "";

        card.innerHTML =
            '<div class="k-kop">' +
                (hasLogo ? '<img src="' + LOGO_JATIM_SRC + '" alt="">' : "") +
                "<div><small>PEMERINTAH PROVINSI JAWA TIMUR \u00b7 DINAS PENDIDIKAN</small>" +
                "<strong>SMA NEGERI 1 SOOKO MOJOKERTO</strong>" +
                "<small>Jl. R.A. Basuni No. 361 Sooko, Kab. Mojokerto 61361</small></div>" +
                (hasLogo ? '<img src="' + LOGO_SRC + '" alt="">' : "") +
            "</div>" +
            '<div class="k-body">' +
                '<div class="k-foto">' + (foto || "FOTO") + "</div>" +
                '<div class="k-data"><span class="k-label">KARTU PELAJAR</span>' +
                    '<strong class="k-nama ' + namaClass(student.nama) + '">' + escHtml(student.nama) + "</strong>" +
                    "<dl><dt>Kelas</dt><dd>" + escHtml(student.kelas || "-") + "</dd>" +
                    "<dt>NIS</dt><dd>" + escHtml(student.nis) + "</dd></dl></div>" +
                '<div class="k-qr"><img src="' + dataUrl + '" alt="QR ' + escHtml(student.nama) + '"></div>' +
            "</div>" +
            '<div class="k-foot"></div>';

        return card;

    }

    function imagesReady(root) {

        const imgs = Array.from(root.querySelectorAll("img"));

        return Promise.all(imgs.map((img) => {

            if (img.complete) return Promise.resolve();

            return new Promise((resolve) => {
                img.onload = resolve;
                img.onerror = resolve;
            });

        }));

    }

    async function printCards() {

        if (rendering || preparingPrint) return;

        const list = visibleStudents.slice();

        if (!list.length) {
            setStatus("Tidak ada siswa untuk dicetak. Kosongkan kolom cari atau ubah kata kuncinya.", "error");
            return;
        }

        cleanupPrint();
        setStatus("");

        preparingPrint = true;

        if (printBtn) printBtn.disabled = true;

        try {

            await ensureQr();

            const hasLogo = await preloadLogo();

            const sheet = document.createElement("div");
            sheet.id = PRINT_SHEET_ID;

            let page = null;

            for (let i = 0; i < list.length; i++) {

                if (i % CARDS_PER_PAGE === 0) {

                    page = document.createElement("div");
                    page.className = "k-page";
                    sheet.appendChild(page);

                }

                const dataUrl = await window.QRCode.toDataURL(qrPayload(list[i]), {
                    width: PRINT_QR_SIZE,
                    margin: 1,
                    errorCorrectionLevel: "M"
                });

                page.appendChild(buildPrintCard(list[i], dataUrl, hasLogo));

                if (printBtn && i % 10 === 0) {
                    printBtn.textContent = "Menyiapkan " + (i + 1) + "/" + list.length + "...";
                    await nextFrame();
                }

            }

            const style = document.createElement("style");
            style.id = PRINT_STYLE_ID;
            style.textContent = PRINT_CSS;

            document.head.appendChild(style);
            document.body.appendChild(sheet);
            document.body.classList.add("printing-kartu");

            await imagesReady(sheet);
            await nextFrame();

            window.print();

        } catch (err) {

            console.warn("Gagal menyiapkan kartu cetak:", err);

            setStatus("Gagal menyiapkan kartu cetak: " + err.message, "error");

            cleanupPrint();

        }

    }

    /* ==========================================
       DATA
    ========================================== */

    async function fetchStudents() {

        const response = await fetch("/api/absensi-students", { cache: "no-store" });
        const raw = await response.text();

        let result;

        try {

            result = JSON.parse(raw);

        } catch (e) {

            throw new Error(
                "Server tidak mengembalikan JSON (HTTP " + response.status + "). "
                + "Cek /api/absensi-students di tab Network."
            );

        }

        return result;

    }

    function normalize(list) {

        return (Array.isArray(list) ? list : []).map((s) => ({
            nis: String(s.nis == null ? "" : s.nis),
            nama: String(s.nama == null ? "" : s.nama),
            kelas: String(s.kelas == null ? "" : s.kelas),
            foto: String(s.foto == null ? "" : s.foto),
            kode: String(s.kode == null ? "" : s.kode),
            digital: s.digital === true
        })).filter((s) => s.nis);

    }

    /* ==========================================
       INIT
    ========================================== */

    async function init() {

        setStatus("");

        try {

            const [result] = await Promise.all([
                fetchStudents(),
                ensureQr()
            ]);

            if (!result.configured) {

                setStatus(result.message || "GOOGLE_SHEET_ID_ABSENSI belum diatur.", "error");
                setCount("Belum dikonfigurasi");
                return;

            }

            if (!result.success) {

                setStatus(result.message || "Gagal memuat data siswa.", "error");
                setCount("Gagal memuat");
                return;

            }

            allStudents = normalize(result.data);

            await applyFilter();

        } catch (err) {

            setStatus("Gagal memuat data siswa: " + err.message, "error");
            setCount("Gagal memuat");

        }

    }

    const digitalBtn = document.getElementById("absensiAdminDigitalBtn");
    if (digitalBtn) {
        digitalBtn.addEventListener("click", () => {
            hanyaDigital = !hanyaDigital;
            digitalBtn.setAttribute("aria-pressed", hanyaDigital ? "true" : "false");
            digitalBtn.textContent = hanyaDigital ? "Kelas Digital: ON" : "Kelas Digital";
            applyFilter();
        });
    }

    if (searchInput) {
        searchInput.addEventListener("input", () => { applyFilter(); });
    }

    if (printBtn) {
        printBtn.addEventListener("click", printCards);
    }

    window.addEventListener("afterprint", cleanupPrint);

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init);
    } else {
        init();
    }

})();
