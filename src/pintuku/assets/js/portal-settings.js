/* PINTUKU — gear pengaturan mengambang. Fokus pada preferensi antarmuka; navigasi ditangani dashboard dan side panel masing-masing modul. */
(() => {
  "use strict";
  if (window.__pintukuSettingsReady) return;
  window.__pintukuSettingsReady = true;

  const KEY = "pintuku-theme";
  const LANG_KEY = "pintuku-language";
  const root = document.documentElement;
  const systemLight = window.matchMedia("(prefers-color-scheme: light)");
  const read = () => { try { return localStorage.getItem(KEY); } catch (_) { return null; } };
  const isLight = () => root.dataset.theme === "light";
  const readLanguage = () => { try { return localStorage.getItem(LANG_KEY) === "en" ? "en" : "id"; } catch (_) { return "id"; } };
  function applyLanguage(language, persist) {
    const lang = language === "en" ? "en" : "id";
    root.lang = lang;
    document.body.dataset.language = lang;
    document.querySelectorAll("[data-pintuku-language]").forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.pintukuLanguage === lang));
    });
    if (persist) { try { localStorage.setItem(LANG_KEY, lang); } catch (_) {} }
    document.dispatchEvent(new CustomEvent("pintuku:languagechange", { detail: { language: lang } }));
  }

  function applyTheme(theme, persist) {
    const light = theme === "light";
    root.dataset.theme = light ? "light" : "dark";
    root.style.colorScheme = light ? "light" : "dark";
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", light ? "#edf3fa" : "#050c18");
    const toggle = document.getElementById("pintukuThemeToggle");
    if (toggle) toggle.setAttribute("aria-pressed", String(!light));
    if (persist) { try { localStorage.setItem(KEY, theme); } catch (_) {} }
  }

  function init() {
    if (document.getElementById("pintukuSettingsTrigger")) return;
    const wrap = document.createElement("div");
    wrap.innerHTML =
      '<button class="ps-trigger" id="pintukuSettingsTrigger" type="button" aria-label="Buka panel pengaturan" aria-haspopup="dialog" aria-expanded="false">' +
        '<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"></path></svg>' +
      '</button>' +
      '<div class="ps-overlay" id="pintukuSettingsOverlay"></div>' +
      '<aside class="ps-drawer" id="pintukuSettingsDrawer" role="dialog" aria-modal="true" aria-label="Panel pengaturan" aria-hidden="true">' +
        '<div class="ps-head"><div><strong>Pengaturan</strong><small>PINTUKU · SMAN 1 Sooko</small></div>' +
        '<button class="ps-close" id="pintukuSettingsClose" type="button" aria-label="Tutup panel">&times;</button></div>' +
        '<div class="ps-body">' +
          '<div class="ps-row"><div class="ps-row-text"><span class="ps-row-title">Mode tampilan</span><span class="ps-row-desc">Beralih antara terang dan gelap</span></div>' +
          '<button class="ps-toggle" id="pintukuThemeToggle" type="button" aria-label="Ganti mode gelap atau terang" aria-pressed="false">' +
          '<span class="ps-toggle-track"><span aria-hidden="true">☀️</span><span aria-hidden="true">🌙</span></span><span class="ps-toggle-thumb"></span></button></div>' +
          '<p class="ps-note">Pilihan tema disimpan di perangkat ini dan berlaku di seluruh halaman portal.</p>' +
          '<div class="ps-language"><div class="ps-row-text"><span class="ps-row-title">Bahasa / Language</span><span class="ps-row-desc">Pilih bahasa antarmuka</span></div><div class="ps-language-switch" role="group" aria-label="Pilih bahasa"><button type="button" data-pintuku-language="id" aria-pressed="true">ID</button><button type="button" data-pintuku-language="en" aria-pressed="false">EN</button></div></div>' +
          '<p class="ps-note">Bahasa antarmuka dapat diubah kapan saja. Dokumen resmi tetap mengikuti bahasa dokumen sumber.</p>' +
          (document.body.dataset.i18nScope ? '' : '<p class="ps-note">Terjemahan EN belum tersedia di halaman ini (tersedia di HUMAS dan Sarpras). / EN translation is not yet available on this page (available in HUMAS and Sarpras).</p>') +
        '</div></aside>';
    while (wrap.firstElementChild) document.body.appendChild(wrap.firstElementChild);

    if (document.body.dataset.portalModule === "tata-usaha-public") {
      const body = document.getElementById("pintukuSettingsDrawer")?.querySelector(".ps-body");
      if (body && !body.querySelector("[data-tu-staff-entry]")) {
        const heading = document.createElement("div");
        heading.className = "ps-sub";
        heading.textContent = "AKSES PETUGAS";
        const link = document.createElement("a");
        link.className = "ps-link";
        link.href = "/tata-usaha/login?next=%2Ftata-usaha%2Fdashboard";
        link.dataset.tuStaffEntry = "true";
        link.innerHTML = '<span>Masuk ke Dashboard TU</span><span aria-hidden="true">→</span>';
        body.append(heading, link);
      }
    }

    if (document.body.dataset.portalModule === "humas") {
      const body = document.getElementById("pintukuSettingsDrawer")?.querySelector(".ps-body");
      if (body && !body.querySelector("[data-humas-access-entry]")) {
        const groups = [
          ["AKSES PETUGAS HUMAS", [
            ["Masuk Staf / Admin Humas", "/humas/kemitraan"],
            ["Masuk Wakasek / Kepsek (Review)", "/humas/admin"]
          ]],
          ["RUANG KERJA HUMAS", [
            ["Kemitraan & MoU", "/humas/kemitraan"],
            ["Proposal & Sponsorship", "/humas/proposal"],
            ["Direktori Alumni", "/humas/alumni"],
            ["Perizinan & Protokoler", "/humas/perizinan"],
            ["Akun layanan HUMAS", "/humas/akun"]
          ]]
        ];
        const here = location.pathname.replace(/\/+$/, "");
        const nodes = [];
        groups.forEach(([title, entries]) => {
          const heading = document.createElement("div");
          heading.className = "ps-sub";
          heading.textContent = title;
          nodes.push(heading);
          entries.forEach(([label, href]) => {
            const link = document.createElement("a");
            link.className = "ps-link";
            link.href = href;
            link.dataset.humasAccessEntry = "true";
            if (here === href) link.setAttribute("aria-current", "page");
            const text = document.createElement("span");
            text.textContent = label;
            const arrow = document.createElement("span");
            arrow.setAttribute("aria-hidden", "true");
            arrow.textContent = "→";
            link.append(text, arrow);
            nodes.push(link);
          });
        });
        const note = document.createElement("p");
        note.className = "ps-note";
        note.textContent = "Login dilakukan di halaman tujuan. Admin/superadmin masuk lewat jalur Staf; Wakasek dan Kepala Sekolah lewat jalur Review.";
        nodes.push(note);
        body.append(...nodes);
      }
    }

    if (document.body.dataset.portalModule === "sarpras") {
      const body = document.getElementById("pintukuSettingsDrawer")?.querySelector(".ps-body");
      if (body && document.querySelector(".sarpras-public") && !body.querySelector("[data-sarpras-section-nav]")) {
        const heading = document.createElement("div");
        heading.className = "ps-sub";
        heading.textContent = "NAVIGASI HALAMAN";
        const nav = document.createElement("nav");
        nav.className = "ps-public-nav";
        nav.dataset.sarprasSectionNav = "true";
        nav.setAttribute("aria-label", "Navigasi portal publik SARPRASIN");
        const sections = [
          ["Ringkasan KPI", "#public-kpi-title"],
          ["Fasilitas", "#fasilitas-publik"],
          ["Pemeliharaan", "#pemeliharaan-publik"],
          ["Pendanaan", "#pendanaan-publik"],
          ["Laporan publik", "#laporan-publik"]
        ];
        sections.forEach(([label, href]) => {
          const link = document.createElement("a");
          link.className = "ps-link";
          link.href = href;
          link.addEventListener("click", () => {
            window.setTimeout(() => {
              nav.querySelectorAll("a").forEach((item) => item.removeAttribute("aria-current"));
              link.setAttribute("aria-current", "location");
              document.getElementById("pintukuSettingsClose")?.click();
            }, 0);
          });
          const title = document.createElement("span");
          title.textContent = label;
          const arrow = document.createElement("span");
          arrow.setAttribute("aria-hidden", "true");
          arrow.textContent = "↗";
          link.append(title, arrow);
          nav.append(link);
        });
        body.prepend(nav);
        body.prepend(heading);
      }
      if (body && !body.querySelector("[data-sarpras-access-entry]")) {
        const heading = document.createElement("div");
        heading.className = "ps-sub";
        heading.textContent = "AKSES PORTAL SARPRAS";
        const entries = [
          ["Masuk Admin / Staff", "/sarpras/admin"],
          ["Masuk Portal Eksekutif", "/sarpras/eksekutif"],
          ["Masuk Guru / Siswa", "/sarpras/pengguna"]
        ];
        const nodes = [heading];
        entries.forEach(([label, href]) => {
          const link = document.createElement("a");
          link.className = "ps-link";
          link.href = href;
          link.dataset.sarprasAccessEntry = "true";
          const title = document.createElement("span");
          title.textContent = label;
          const arrow = document.createElement("span");
          arrow.setAttribute("aria-hidden", "true");
          arrow.textContent = "→";
          link.append(title, arrow);
          nodes.push(link);
        });
        const note = document.createElement("p");
        note.className = "ps-note";
        note.textContent = "Jalur ini saat ini membuka pratinjau UI. Form login dan verifikasi hak akses belum diaktifkan.";
        nodes.push(note);
        body.append(...nodes);
      }
    }

    const trigger = document.getElementById("pintukuSettingsTrigger");
    const overlay = document.getElementById("pintukuSettingsOverlay");
    const drawer = document.getElementById("pintukuSettingsDrawer");
    const set = (open) => {
      drawer.classList.toggle("open", open);
      overlay.classList.toggle("open", open);
      drawer.setAttribute("aria-hidden", String(!open));
      trigger.setAttribute("aria-expanded", String(open));
      if (open) document.getElementById("pintukuSettingsClose").focus(); else trigger.focus({ preventScroll: true });
    };
    trigger.addEventListener("click", () => set(!drawer.classList.contains("open")));
    overlay.addEventListener("click", () => set(false));
    document.getElementById("pintukuSettingsClose").addEventListener("click", () => set(false));
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && drawer.classList.contains("open")) set(false); });
    document.getElementById("pintukuThemeToggle").addEventListener("click", () => applyTheme(isLight() ? "dark" : "light", true));
    drawer.querySelectorAll("[data-pintuku-language]").forEach((button) => button.addEventListener("click", () => applyLanguage(button.dataset.pintukuLanguage, true)));
    applyTheme(isLight() ? "light" : "dark");
    applyLanguage(readLanguage(), false);
  }

  const saved = read();
  applyTheme(saved === "light" || saved === "dark" ? saved : (systemLight.matches ? "light" : "dark"));
  applyLanguage(readLanguage(), false);
  systemLight.addEventListener && systemLight.addEventListener("change", (e) => {
    const pref = read();
    if (pref !== "light" && pref !== "dark") applyTheme(e.matches ? "light" : "dark");
  });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
