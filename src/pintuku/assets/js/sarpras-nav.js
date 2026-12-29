/* Sarpras — navigasi sidebar seragam dengan submenu untuk semua halaman kerja (publik, admin, eksekutif, pengguna).
 * Peningkatan progresif: markup dan skrip halaman tidak diubah. Elemen dipindah ke dalam shell dan hanya satu
 * tampilan ditampilkan per pilihan (hash), sehingga tidak perlu scroll panjang. Tautan #hash lama tetap berfungsi. */
const boot = () => {
  "use strict";
  const main = document.querySelector("main.portal-wrap");
  if (!main || document.body.dataset.portalModule !== "sarpras" || main.querySelector(".sa-shell")) return;

  // views: id tampilan -> selector elemen di dalam <main>. Awalan "prev:" = saudara sebelumnya dari elemen itu.
  const PAGES = {
    public: {
      hide: [".sd-local-nav"],
      menu: [
        { label: "Ringkasan", icon: "⌂", items: [["public-kpi-title", "Ringkasan KPI", [".service-hero", "section[aria-labelledby='public-kpi-title']"]]] },
        { label: "Fasilitas", icon: "▦", items: [["fasilitas-publik", "Fasilitas sekolah", ["#fasilitas-publik"]]] },
        { label: "Pemeliharaan", icon: "⌁", items: [["pemeliharaan-publik", "Status pemeliharaan", ["#pemeliharaan-publik"]]] },
        { label: "Pendanaan", icon: "＋", items: [["pendanaan-publik", "Dukungan & pendanaan", ["#pendanaan-publik", "section[aria-labelledby='support-title']:not(#pendanaan-publik)"]]] },
        { label: "Laporan", icon: "▤", items: [["laporan-publik", "Laporan publik", ["#laporan-publik"]]] },
        { label: "Akses portal", icon: "◈", items: [["portal-akses", "Pintu akses", ["#portal-akses"]]] }
      ]
    },
    admin: {
      hide: [".sd-local-nav", ".sp-admin-back-row"],
      menu: [
        { label: "Ikhtisar", icon: "⌂", items: [["ikhtisar", "Ringkasan", ["#ikhtisar", ".sp-admin-kpis", ".sp-admin-integrity-note"]], ["perhatian", "Kontrol & perhatian", ["#perhatian"]]] },
        { label: "Inventaris", icon: "▦", items: [["data-aset", "Data aset", ["#data-aset"]], ["registrasi-aset", "Registrasi aset", ["#registrasi-aset"]], ["lokasi", "Ruang & lokasi", ["#lokasi"]], ["status-aset", "Status & penghapusan", ["#status-aset"]], ["impor", "Impor & migrasi", ["#impor"]]] },
        { label: "Pengadaan", icon: "＋", items: [["pembelian", "Pembelian & perolehan", ["#pembelian"]]] },
        { label: "Mutasi", icon: "⇄", items: [["mutasi", "Mutasi aset", ["#mutasi"]]] },
        { label: "Pemeliharaan", icon: "⌁", items: [["pemeliharaan", "Tiket pemeliharaan", ["#pemeliharaan"]]] },
        { label: "Stock opname", icon: "✓", items: [["stock-opname", "Pemeriksaan fisik", ["#stock-opname"]]] },
        { label: "Laporan", icon: "▤", items: [["laporan", "Laporan & ekspor", ["#laporan"]], ["riwayat", "Riwayat aktivitas", ["#riwayat"]]] }
      ]
    },
    eksekutif: {
      hide: [".sd-local-nav", ".sp-back"],
      menu: [
        { label: "Ringkasan", icon: "⌂", items: [["eksekutif-kpi", "Indikator utama", ["#eksekutif-kpi", "prev:#tren-aset", ".sd-access-note"]]] },
        { label: "Analisis", icon: "▦", items: [["tren-aset", "Tren & risiko", ["#tren-aset"]], ["komposisi-aset", "Komposisi aset", ["#komposisi-aset > section:not(#anggaran-aset)"]], ["anggaran-aset", "Anggaran & pendanaan", ["#anggaran-aset"]]] },
        { label: "Prioritas", icon: "✓", items: [["prioritas-aset", "Prioritas keputusan", ["#prioritas-aset", "prev:#prioritas-aset"]]] }
      ]
    },
    pengguna: {
      hide: [".su-nav", ".su-back-link"],
      menu: [
        { label: "Beranda", icon: "⌂", items: [["beranda", "Beranda layanan", ["#beranda", ".su-welcome", ".su-contact-strip"]]] },
        { label: "Fasilitas", icon: "▦", items: [["fasilitas", "Direktori fasilitas", ["#fasilitas"]], ["inventaris", "Inventaris ruang", ["#inventaris"]]] },
        { label: "Pelaporan", icon: "⌁", items: [["pelaporan", "Sampaikan laporan", ["#pelaporan"]], ["pelacakan", "Pantau status", ["#pelacakan"]]] },
        { label: "Panduan", icon: "?", items: [["panduan", "Panduan layanan", ["#panduan"]]] }
      ]
    }
  };
  const MODULES = [
    ["public", "Portal publik", "/sarpras", null],
    ["admin", "Admin / Staff", "/sarpras/admin", ["admin_sarpras", "staff_sarpras", "arsiparis"]],
    ["eksekutif", "Eksekutif", "/sarpras/eksekutif", ["wakasek_sarpras", "principal", "admin_sarpras"]],
    ["pengguna", "Guru / Siswa", "/sarpras/pengguna", ["admin_sarpras", "staff_sarpras", "arsiparis", "wakasek_sarpras", "principal", "operator", "teacher", "homeroom_teacher", "student"]]
  ];

  const pageKey = main.dataset.saPage || "";
  const page = PAGES[pageKey];
  if (!page) return;

  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
  const resolve = (sel) => {
    if (sel.startsWith("prev:")) { const t = main.querySelector(sel.slice(5)); return t && t.previousElementSibling ? [t.previousElementSibling] : []; }
    return [...main.querySelectorAll(sel)];
  };

  // Hitung anggota tiap tampilan sebelum DOM dipindah.
  const views = new Map(); // id -> elemen[]
  const menu = [];
  for (const g of page.menu) {
    const items = [];
    for (const [id, label, sels] of g.items) {
      const els = sels.flatMap(resolve);
      if (!els.length) continue;
      views.set(id, els); items.push([id, label]);
    }
    if (items.length) menu.push({ ...g, items });
  }
  if (!menu.length) return;
  page.hide.forEach((s) => main.querySelectorAll(s).forEach((e) => e.classList.add("sa-gone")));
  const defaultView = menu[0].items[0][0];

  const spSide = document.getElementById("spSidebar"); // sidebar modul dari sarpras-shell.js (bila ada)
  const shell = el("div", "sa-shell");
  const side = el("aside", "sa-side"); side.id = "saSide";
  const content = el("div", "sa-content");
  while (main.firstChild) content.appendChild(main.firstChild);
  const bar = el("div", "sa-mobilebar");
  const toggle = el("button", "sa-toggle", "☰ Menu");
  toggle.type = "button"; toggle.setAttribute("aria-controls", "saSide"); toggle.setAttribute("aria-expanded", "false");
  const here = el("strong", "sa-here");
  bar.append(toggle, here);
  if (!spSide) content.insertBefore(bar, content.firstChild);

  // Pintasan antar-modul Sarpras (hanya yang boleh diakses peran saat ini).
  const role = (window.sarprasAuth && window.sarprasAuth.getRole && window.sarprasAuth.getRole()) || "";
  const mods = el("div", "sa-modules");
  for (const [key, label, href, roles] of MODULES) {
    if (roles && !roles.includes(role)) continue;
    const a = el("a", "sa-mod", label); a.href = href;
    if (key === pageKey) a.setAttribute("aria-current", "page");
    mods.append(a);
  }
  if (!role) { const a = el("a", "sa-mod", "Masuk"); a.href = "/sarpras/login"; mods.append(a); }

  const nav = el("nav", "sa-nav"); nav.setAttribute("aria-label", "Menu halaman Sarpras");
  const links = new Map();
  const groups = [];
  for (const g of menu) {
    const box = el("div", "sa-group");
    const single = g.items.length === 1;
    const head = single ? el("a", "sa-group-head sa-link") : el("button", "sa-group-head");
    head.append(el("span", "sa-icon", g.icon), el("span", "sa-label", g.label));
    if (single) { head.href = "#" + g.items[0][0]; links.set(g.items[0][0], head); box.append(head); }
    else {
      head.type = "button"; head.setAttribute("aria-expanded", "false"); head.append(el("span", "sa-chev", "▾"));
      const sub = el("div", "sa-sub");
      for (const [id, label] of g.items) { const a = el("a", "sa-link", label); a.href = "#" + id; links.set(id, a); sub.append(a); }
      head.addEventListener("click", () => { const open = !box.classList.contains("is-open"); box.classList.toggle("is-open", open); head.setAttribute("aria-expanded", String(open)); });
      box.append(head, sub);
    }
    nav.append(box); groups.push({ box, head, g });
  }
  const backdrop = el("div", "sa-backdrop"); backdrop.hidden = true;
  if (spSide) {
    // Satu sidebar: menu halaman disisipkan ke sidebar modul, setelah menu utama.
    nav.classList.add("sa-nav-in-shell");
    const cap = el("div", "sp-side-caption", "Menu halaman");
    const rule = spSide.querySelector(".sp-side-rule");
    spSide.insertBefore(cap, rule); spSide.insertBefore(nav, rule);
    document.querySelectorAll(".sp-chips").forEach((c) => c.classList.add("sa-gone"));
    main.append(content);
    nav.addEventListener("click", (e) => { if (e.target.closest("a")) { const bd = document.querySelector(".sp-backdrop.is-visible"); if (bd) bd.click(); } });
  } else {
    side.append(el("div", "sa-side-title", "Modul Sarpras"), mods, el("div", "sa-side-title", "Menu halaman"), nav);
    shell.append(side, content);
    main.append(shell, backdrop);
  }
  document.documentElement.classList.add("sa-on");
  if (spSide) document.documentElement.classList.add("sa-in-shell");

  const managed = new Set([...views.values()].flat());
  const parents = new Set([...managed].map((e) => e.parentElement).filter((p) => p && p !== content));

  function setDrawer(open) {
    document.body.classList.toggle("sa-nav-open", open);
    toggle.setAttribute("aria-expanded", String(open));
    backdrop.hidden = !open;
  }
  toggle.addEventListener("click", () => setDrawer(!document.body.classList.contains("sa-nav-open")));
  backdrop.addEventListener("click", () => setDrawer(false));
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") setDrawer(false); });

  const currentView = () => { const id = decodeURIComponent((location.hash || "").slice(1)); return views.has(id) ? id : defaultView; };
  function render(scroll) {
    const view = currentView();
    const shown = new Set(views.get(view));
    managed.forEach((e) => e.classList.toggle("sa-off", !shown.has(e)));
    parents.forEach((p) => p.classList.toggle("sa-off", ![...p.children].some((c) => !c.classList.contains("sa-off") && !c.classList.contains("sa-gone"))));
    for (const [id, a] of links) { if (id === view) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); }
    let label = "";
    for (const { box, head, g } of groups) {
      const item = g.items.find(([id]) => id === view);
      box.classList.toggle("is-active", !!item);
      if (item) { box.classList.add("is-open"); if (head.tagName === "BUTTON") head.setAttribute("aria-expanded", "true"); label = g.items.length > 1 ? g.label + " · " + item[1] : g.label; }
    }
    here.textContent = label;
    setDrawer(false);
    if (scroll) window.scrollTo({ top: Math.max(0, content.getBoundingClientRect().top + window.scrollY - 84), behavior: "auto" });
  }
  window.addEventListener("hashchange", () => render(true));
  render(false);
};
const start = () => setTimeout(boot, 0);
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true }); else start();
