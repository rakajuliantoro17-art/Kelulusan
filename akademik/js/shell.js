/*
==========================================================
SMANSASOO Academic Portal
Shell (Navbar + Sidebar + Footer)
Version : 2.3.0
==========================================================
Satu-satunya tempat markup navbar & sidebar situs
didefinisikan. Setiap halaman (sekarang maupun nanti) cukup
menaruh SATU elemen kosong sebagai baris pertama di <body>,
lalu memuat file ini di akhir <body>:

  <body data-page="nilai">

      <div id="shellNav"></div>

      ... seluruh isi halaman seperti biasa ...

      <div id="shellFooter"></div>

      <script src="js/config.js"></script>
      <script src="js/utils.js"></script>
      <script src="js/shell.js"></script>

  </body>

Shell akan otomatis:
1. Mengisi #shellNav dengan navbar (logo + menu + tombol
   hamburger).
2. Memindahkan SEMUA elemen <body> lainnya (termasuk
   #shellFooter) ke dalam <div class="app-content">, lalu
   menaruhnya di sebelah sidebar (<div class="app-layout">).
   Jadi halaman lama tidak perlu ditulis ulang markup-nya.
3. Mengisi #shellFooter seperti biasa.
4. Memasang sidebar (drawer di mobile, kolom tetap di
   desktop >=1024px) + overlay penutup.
5. Memuat statistik pengunjung (css/stats-panel.css,
   js/stats-tracker.js, js/stats-panel.js) secara otomatis,
   jadi halaman TIDAK perlu menyertakan tag statistik sendiri.

CHANGELOG (v2.0.0):
- Sebelumnya ada 4 pola navbar berbeda di situs ini: dropdown
  versi lama shell.js, navbar custom index.html (css/navbar.css),
  sidebar penuh khusus pages/prestasi.html, dan topbar lokal
  pages/rekap.html. Semuanya digabung jadi SATU sistem di file
  ini (pola sidebar prestasi.html yang paling lengkap, jadi
  itu yang dipakai sebagai basis), supaya semua halaman
  konsisten.
- Kenapa render lewat JS (bukan fetch() partial .html): tidak
  ada request tambahan, tidak ada flash-of-unstyled-content,
  dan tetap jalan walau dibuka dari file:// saat development
  lokal.

CHANGELOG (v2.1.0):
- Sidebar bisa di-minimize (kolom ikon saja) lewat tombol
  chevron di sidebar ATAU shortcut keyboard Ctrl+B / Cmd+B.
  Preferensi disimpan di localStorage, konsisten di semua
  halaman. Lihat wireSidebarCollapse().
- Tiap link sidebar sekarang punya title="" (tooltip native)
  supaya tetap jelas maksudnya saat collapsed jadi ikon saja.

CHANGELOG (v2.2.0):
- Statistik pengunjung dimuat otomatis dari sini untuk SEMUA
  halaman (lihat loadStats()). Dijalankan SETELAH
  Shell.initialize() supaya tombol #statsPanelToggle sudah ada
  di DOM saat js/stats-panel.js berjalan. Tag statis
  stats-panel.css / stats-tracker.js / stats-panel.js di tiap
  halaman sebaiknya dihapus; kalau masih ada, loadStats()
  mendeteksinya dan tidak memuat ganda.
- NOTE: karena dimuat setelah DOMContentLoaded, stats-tracker.js
  dan stats-panel.js harus memakai pola:
    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init);
    } else { init(); }

CHANGELOG (v2.3.0):
- Shell.loadStats() juga memuat js/admin-auth.js dan
  js/settings-panel.js. Hasilnya: tombol roda gigi "Pengaturan" di
  navbar (menu khusus admin, mis. Absensi Scan) muncul di semua
  halaman tanpa mengubah halaman satu per satu.

Halaman menandai dirinya lewat atribut pada <body>:
  data-page="home"         -> index.html
  data-page="pengumuman"   -> pages/pengumuman.html
  data-page="nilai"        -> pages/nilai.html
  data-page="rekap"        -> pages/rekap.html
  data-page="kelulusan"    -> pages/kelulusan.html
  data-page="prestasi"     -> pages/prestasi.html
  data-page="rapor"        -> pages/rapor.html
  data-page="simulasi-tka" -> pages/simulasi-tka.html
  data-page="jadwal"       -> pages/jadwal.html
  data-page="rasionalisasi"-> pages/rasionalisasi.html
  data-page="profil-belajar" -> pages/profil-belajar.html
  data-page="about"        -> pages/about.html
  data-page="privacy"      -> pages/privacy.html

Link baru untuk fitur mendatang TINGGAL ditambahkan ke
NAV_LINKS di bawah, tidak perlu edit tiap halaman satu-satu.
Untuk link yang menuju situs LAIN (bukan halaman di portal
ini, mis. "elearning" ke Moodle sekolah di lms.sman1sooko.sch.id),
tambahkan "external: true" -- otomatis dibuka di tab baru
(target="_blank" rel="noopener") dan diberi ikon panah kecil.

Sidebar per-halaman tambahan (opsional, dipasang oleh halaman
itu sendiri lewat inline <script> SEBELUM tag <script src=
"js/shell.js">) mis. dipakai pages/prestasi.html untuk daftar
lompat "Di Halaman Ini":

  <script>
    window.SHELL_PAGE_SECTIONS = [
        { id: "sekolah", label: "Ringkasan Sekolah", icon: "🏫" },
        { id: "peringkat", label: "Peringkat Nasional", icon: "🥇" }
    ];
    window.SHELL_EXTERNAL_LINK = {
        href: "https://simt.kemendikdasmen.go.id/...",
        label: "Buka Data Resmi di SIMT"
    };
  </script>
==========================================================
*/

// Harus di top level (bukan di dalam callback) supaya
// document.currentScript terisi. Dipakai loadStats() untuk
// menghitung base path yang benar dari / maupun /pages/.
const SHELL_SCRIPT_SRC = document.currentScript ? document.currentScript.src : "";

window.Shell = (() => {

    /* ==========================================
       REGISTRY LINK NAVIGASI
       (satu-satunya tempat menambah menu baru)
    ========================================== */

    const NAV_LINKS = [
        { key: "home", label: "Dashboard Akademik", href: "/akademik/dashboard", icon: "🏠" },
        { key: "kenaikan-kelas", label: "Kenaikan Kelas", href: "/akademik/", icon: "🏫" },
        { key: "pengumuman", label: "Pengumuman", href: "/akademik/pages/pengumuman.html", icon: "📢" },
        { key: "nilai", label: "Nilai", href: "/akademik/pages/nilai.html", icon: "📝" },
        { key: "kelulusan", label: "Kelulusan", href: "/akademik/pages/kelulusan.html", icon: "🎓" },
        { key: "prestasi", label: "Prestasi", href: "/akademik/pages/prestasi.html", icon: "🏆" },
        { key: "rapor", label: "Rapor Pendidikan", href: "/akademik/pages/rapor.html", icon: "📈" },
        { key: "simulasi-tka", label: "Simulasi TKA", href: "/akademik/pages/simulasi-tka.html", icon: "🧠" },
        { key: "jadwal", label: "Jadwal Pelajaran", href: "/akademik/pages/jadwal.html", icon: "🗓️" },
        { key: "rasionalisasi", label: "Rasionalisasi SNBP", href: "/akademik/pages/rasionalisasi.html", icon: "🎯" },
        { key: "profil-belajar", label: "Profil Belajar", href: "/akademik/pages/profil-belajar.html", icon: "🧭" },
        { key: "digital-kelas", label: "Digital Kelas", icon: "💻", children: [
            { key: "identifikasi-skill", label: "Identifikasi Skill", href: "/akademik/pages/identifikasi-skill.html", icon: "🧭" },
            { key: "absensi-rekap", label: "Rekap Kelas Digital", href: "/akademik/pages/kelas-digital.html", icon: "📊" },
            { key: "elearning", label: "LMS Sekolah", href: "http://lms.sman1sooko.sch.id/elearning/", icon: "↗", external: true }
        ] }
    ];

    // Ditambahkan di footer saja (tidak memenuhi navbar/sidebar utama).
    const FOOTER_EXTRA_LINKS = [
        { label: "Tentang", href: "/akademik/pages/about.html" },
        { label: "Privasi", href: "/akademik/pages/privacy.html" }
    ];

    function activePage() {

        return document.body.dataset.page || "";

    }

    /* ==========================================
       NAVBAR
    ========================================== */

    function navbarHTML() {

        return `

        <nav class="app-navbar" style="display:flex;align-items:center;justify-content:space-between;gap:16px">

            <div class="app-navbar-left">

                <button type="button" class="app-hamburger" id="appSidebarToggle" aria-label="Buka menu" aria-expanded="false">
                    &#9776;
                </button>

                <a href="/" class="app-navbar-brand" aria-label="Kembali ke dashboard utama PINTUKU" title="Dashboard utama PINTUKU">
                    <img src="/assets/shared/logos/sman1-sooko.png" alt="Logo ${CONFIG.SCHOOL_NAME}">
                    <strong>${CONFIG.SCHOOL_NAME}</strong>
                </a>

            </div>
            <span class="pintuku-online-indicator" role="status" style="display:inline-flex;align-items:center;gap:8px;padding:7px 11px;border:1px solid rgba(34,197,94,.25);border-radius:999px;background:rgba(34,197,94,.09);color:#86efac;font-size:11px;font-weight:800;white-space:nowrap"><i aria-hidden="true" style="width:8px;height:8px;border-radius:50%;background:#22c55e;box-shadow:0 0 0 4px rgba(34,197,94,.13)"></i> Online</span>

        </nav>

        `;

    }

    /* ==========================================
       SIDEBAR
    ========================================== */

    function sidebarHTML() {

        const activeKey = activePage();

        const pageSections = Array.isArray(window.SHELL_PAGE_SECTIONS) ? window.SHELL_PAGE_SECTIONS : [];
        const externalLink = window.SHELL_EXTERNAL_LINK || null;

        return `

        <div class="app-sidebar-head">

            <p class="app-sidebar-title">Menu Situs</p>

            <button
                type="button"
                class="app-sidebar-collapse-btn"
                id="appSidebarCollapseBtn"
                aria-label="Perkecil sidebar (Ctrl+B)"
                title="Perkecil / perbesar sidebar (Ctrl+B)">
                &#10094;
            </button>

        </div>

        <nav>

            ${NAV_LINKS.map((link) => {
                if (link.children) {
                    const activeChild = link.children.some((child) => child.key === activeKey);
                    return `<details class="app-sidebar-group" ${activeChild ? "open" : ""}>
                        <summary title="${link.label}"><span class="icon">${link.icon}</span><span class="label">${link.label}</span><span class="app-sidebar-group-chevron">⌄</span></summary>
                        <div class="app-sidebar-subnav">${link.children.map((child) => `<a href="${child.href}" class="${child.key === activeKey ? "active" : ""}" title="${child.label}"${child.external ? ` target="_blank" rel="noopener"` : ""}><span class="icon">${child.icon}</span><span class="label">${child.label}</span>${child.external ? ` <span class="app-sidebar-ext-ico" aria-hidden="true">&#8599;</span>` : ""}</a>`).join("")}</div>
                    </details>`;
                }
                return `<a href="${link.href}" class="${link.key === activeKey ? "active" : ""}" title="${link.label}"${link.external ? ` target="_blank" rel="noopener"` : ""}><span class="icon">${link.icon}</span> <span class="label">${link.label}</span>${link.external ? ` <span class="app-sidebar-ext-ico" aria-hidden="true">&#8599;</span>` : ""}</a>`;
            }).join("")}

        </nav>

        ${pageSections.length ? `

        <p class="app-sidebar-title">Di Halaman Ini</p>

        <nav id="sectionNav">

            ${pageSections.map((s) => `
                <a href="#${s.id}" data-section="${s.id}" title="${s.label}">
                    <span class="icon">${s.icon || "&bull;"}</span> <span class="label">${s.label}</span>
                </a>
            `).join("")}

        </nav>

        ` : ""}

        ${externalLink ? `

        <div class="app-sidebar-external">
            <a href="${externalLink.href}" target="_blank" rel="noopener">
                ${externalLink.label} &rarr;
            </a>
        </div>

        ` : ""}

        <button
            type="button"
            class="app-sidebar-stats-toggle${externalLink ? "" : " app-sidebar-stats-toggle-pinned"}"
            id="statsPanelToggle"
            title="Statistik Pengunjung"
            aria-haspopup="dialog"
            aria-expanded="false">
            <span class="icon">📊</span> <span class="label">Statistik Pengunjung</span>
        </button>

        `;

    }

    /* ==========================================
       FOOTER
    ========================================== */

    function renderFooter() {

        const mount = document.getElementById("shellFooter");

        if (!mount) return;

        const year = (window.Utils && Utils.getCurrentYear) ? Utils.getCurrentYear() : new Date().getFullYear();

        mount.innerHTML = `

        <footer class="shell-footer">

            <div class="container shell-footer-inner">

                <div class="shell-footer-links">

                    ${FOOTER_EXTRA_LINKS.map((link) => `<a href="${link.href}">${link.label}</a>`).join("")}

                </div>

                <p>&copy; ${year} ${CONFIG.SCHOOL_NAME}</p>

                <small>${CONFIG.APP_NAME} &middot; v${CONFIG.VERSION}</small>

            </div>

        </footer>

        `;

    }

    /* ==========================================
       LAYOUT: bungkus isi halaman + pasang sidebar
    ========================================== */

    function buildLayout(navMount) {

        // Pindahkan semua elemen <body> lain (kecuali navbar)
        // ke dalam .app-content, tanpa perlu halaman menulis
        // ulang markup-nya.
        const contentWrap = document.createElement("div");
        contentWrap.className = "app-content";

        Array.from(document.body.children).forEach((el) => {

            if (el === navMount) return;

            contentWrap.appendChild(el);

        });

        const overlay = document.createElement("div");
        overlay.className = "app-sidebar-overlay";
        overlay.id = "appSidebarOverlay";

        const sidebar = document.createElement("aside");
        sidebar.className = "app-sidebar";
        sidebar.id = "appSidebar";
        sidebar.innerHTML = sidebarHTML();

        const layout = document.createElement("div");
        layout.className = "app-layout";
        layout.appendChild(sidebar);
        layout.appendChild(contentWrap);

        document.body.appendChild(overlay);
        document.body.appendChild(layout);

        return { overlay, sidebar };

    }

    /* ==========================================
       INTERAKSI: buka/tutup sidebar (mobile)
    ========================================== */

    function wireSidebarToggle(overlay, sidebar) {

        const toggle = document.getElementById("appSidebarToggle");

        function close() {

            document.body.classList.remove("sidebar-open");

            if (toggle) toggle.setAttribute("aria-expanded", "false");

        }

        function open() {

            document.body.classList.add("sidebar-open");

            if (toggle) toggle.setAttribute("aria-expanded", "true");

        }

        if (toggle) {

            toggle.addEventListener("click", () => {

                document.body.classList.contains("sidebar-open") ? close() : open();

            });

        }

        if (overlay) {

            overlay.addEventListener("click", close);

        }

        sidebar.querySelectorAll("a").forEach((link) => {

            link.addEventListener("click", close);

        });

    }

    /* ==========================================
       SCROLL-SPY (opsional, untuk "Di Halaman Ini")
    ========================================== */

    function wireScrollSpy() {

        const pageSections = Array.isArray(window.SHELL_PAGE_SECTIONS) ? window.SHELL_PAGE_SECTIONS : [];

        if (!pageSections.length || !("IntersectionObserver" in window)) return;

        const sections = pageSections
            .map((s) => document.getElementById(s.id))
            .filter(Boolean);

        const links = document.querySelectorAll("#sectionNav a");

        if (!sections.length || !links.length) return;

        const observer = new IntersectionObserver((entries) => {

            entries.forEach((entry) => {

                if (!entry.isIntersecting) return;

                links.forEach((link) => {

                    link.classList.toggle(
                        "active",
                        link.dataset.section === entry.target.id
                    );

                });

            });

        }, { rootMargin: "-40% 0px -50% 0px" });

        sections.forEach((section) => observer.observe(section));

    }

    /* ==========================================
       SIDEBAR MINIMIZE (desktop) -- tombol chevron
       + shortcut keyboard Ctrl+B (Cmd+B di Mac).
       Preferensi disimpan di localStorage supaya
       konsisten dipindah-pindah halaman.
    ========================================== */

    const COLLAPSE_STORAGE_KEY = "smansasoo-sidebar-collapsed";

    function isCollapsed() {

        try {
            return localStorage.getItem(COLLAPSE_STORAGE_KEY) === "1";
        } catch (e) {
            return false;
        }

    }

    function setCollapsed(collapsed) {

        document.body.classList.toggle("sidebar-collapsed", collapsed);

        const btn = document.getElementById("appSidebarCollapseBtn");

        if (btn) {
            btn.setAttribute("aria-label", collapsed ? "Perbesar sidebar (Ctrl+B)" : "Perkecil sidebar (Ctrl+B)");
        }

        try {
            localStorage.setItem(COLLAPSE_STORAGE_KEY, collapsed ? "1" : "0");
        } catch (e) {
            // localStorage tidak tersedia -- abaikan, cukup state di memori.
        }

    }

    function wireSidebarCollapse() {

        // Terapkan preferensi tersimpan begitu shell dimuat.
        setCollapsed(isCollapsed());

        const btn = document.getElementById("appSidebarCollapseBtn");

        if (btn) {

            btn.addEventListener("click", () => {

                setCollapsed(!document.body.classList.contains("sidebar-collapsed"));

            });

        }

        // Ctrl+B / Cmd+B -- hanya efektif di desktop (sidebar
        // dock tetap), CSS-nya sendiri sudah di-scope ke situ,
        // jadi aman dipasang global tanpa cek lebar layar di JS.
        document.addEventListener("keydown", (event) => {

            const isShortcut = (event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey
                && event.key.toLowerCase() === "b";

            if (!isShortcut) return;

            event.preventDefault();

            setCollapsed(!document.body.classList.contains("sidebar-collapsed"));

        });

    }

    /* ==========================================
       STATISTIK PENGUNJUNG
       Dimuat otomatis di semua halaman. Dipanggil
       SETELAH initialize() supaya #statsPanelToggle
       sudah ada di DOM saat stats-panel.js berjalan.
    ========================================== */

    function loadStats() {

        if (window.__statsLoaded) return;

        window.__statsLoaded = true;

        // Base path dari lokasi shell.js sendiri (aman dari / maupun /pages/)
        const base = SHELL_SCRIPT_SRC
            ? SHELL_SCRIPT_SRC.replace(/js\/shell\.js.*$/, "")
            : "/";

        if (!document.querySelector('link[href*="stats-panel.css"]')) {

            const css = document.createElement("link");
            css.rel = "stylesheet";
            css.href = base + "css/stats-panel.css";
            document.head.appendChild(css);

        }

        const load = (file) => new Promise((resolve, reject) => {

            // Kalau halaman masih punya tag statisnya, jangan dimuat lagi
            if (document.querySelector(`script[src*="${file}"]`)) return resolve();

            const s = document.createElement("script");
            s.src = base + "js/" + file;
            s.onload = resolve;
            s.onerror = reject;
            document.body.appendChild(s);

        });

        // Urutan penting: tracker, panel statistik, autentikasi, lalu drawer pengaturan.
        ["stats-panel.css", "settings-drawer.css"].forEach((file) => {
            if (document.querySelector(`link[href*="${file}"]`)) return;
            const css = document.createElement("link");
            css.rel = "stylesheet";
            css.href = base + "css/" + file;
            document.head.appendChild(css);
        });

        load("stats-tracker.js")
            .then(() => load("stats-panel.js"))
            .catch((e) => console.warn("Statistik gagal dimuat", e))
            .then(() => load("admin-auth.js"))
            .then(() => load("settings-drawer.js"))
            .catch((e) => console.warn("Panel Pengaturan gagal dimuat", e));

    }

    /* ==========================================
       INIT
    ========================================== */

    function initialize() {

        const navMount = document.getElementById("shellNav");

        if (!navMount) return;

        navMount.innerHTML = navbarHTML();

        // Presentation-only refinement shared by all Academic pages.
        const moduleBase = SHELL_SCRIPT_SRC
            ? SHELL_SCRIPT_SRC.replace(/js\/shell\.js.*$/, "")
            : "/akademik/";
        if (!document.querySelector('link[data-akademik-uiux="true"]')) {
            const uiuxStyles = document.createElement("link");
            uiuxStyles.rel = "stylesheet";
            uiuxStyles.href = moduleBase + "css/akademik-uiux.css";
            uiuxStyles.dataset.akademikUiux = "true";
            document.head.appendChild(uiuxStyles);
        }

        if (!document.querySelector("style[data-digital-kelas-nav]")) {
            const navStyle = document.createElement("style");
            navStyle.dataset.digitalKelasNav = "true";
            navStyle.textContent = ".app-sidebar-group{margin:2px 0}.app-sidebar-group>summary{display:flex;align-items:center;gap:12px;list-style:none;cursor:pointer;padding:11px 14px;border-radius:12px;font-weight:600}.app-sidebar-group>summary::-webkit-details-marker{display:none}.app-sidebar-group-chevron{margin-left:auto}.app-sidebar-subnav{padding:3px 0 5px 18px}.app-sidebar-subnav>a{display:flex;align-items:center;gap:10px;padding:9px 12px;margin:2px 0;border-radius:10px;text-decoration:none;color:inherit;font-size:.92em}.app-sidebar-subnav>a.active{font-weight:700;background:rgba(59,130,246,.14)}body.sidebar-collapsed .app-sidebar-group>.app-sidebar-subnav{display:none}body.sidebar-collapsed .app-sidebar-group>summary .label,body.sidebar-collapsed .app-sidebar-group>summary .app-sidebar-group-chevron{display:none}";
            document.head.appendChild(navStyle);
        }

        const { overlay, sidebar } = buildLayout(navMount);

        renderFooter();

        wireSidebarToggle(overlay, sidebar);
        wireSidebarCollapse();
        wireScrollSpy();

    }

    return {

        NAV_LINKS,

        initialize,

        loadStats

    };

})();

document.addEventListener("DOMContentLoaded", () => {

    Shell.initialize();   // sidebar + tombol #statsPanelToggle sudah ada setelah ini
    Shell.loadStats();    // baru muat tracker & panel statistik

});
