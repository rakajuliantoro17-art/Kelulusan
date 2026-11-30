/* Public Sarpras dashboard — verified-data-only state until a public aggregate API is connected. */
(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const root = $("spPublicKpis");
  if (!root) return;

  const unavailable = "Belum tersedia";
  const cards = [
    ["total", "Total aset", "Menunggu integrasi inventaris terverifikasi"],
    ["health", "Indeks kondisi aset", "Menunggu metodologi dan data pemeriksaan tervalidasi"],
    ["attention", "Aset perlu penanganan", "Menunggu data pemeliharaan dan kondisi aktual"],
    ["rooms", "Ruang & fasilitas", "Menunggu master data ruang terverifikasi"]
  ];
  const descriptions = {
    total: "Jumlah aset resmi belum dipublikasikan karena sumber data inventaris publik belum terhubung dan diverifikasi.",
    health: "Indeks kondisi belum ditampilkan sampai metodologi perhitungan dan hasil pemeriksaan aset disahkan.",
    attention: "Jumlah aset yang memerlukan penanganan belum tersedia sampai data kondisi dan pemeliharaan tervalidasi.",
    rooms: "Jumlah ruang dan fasilitas akan ditampilkan setelah master data ruang diverifikasi."
  };

  root.replaceChildren();
  cards.forEach(([key, label, note]) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "sp-public-kpi sp-public-kpi-button";
    button.dataset.kpi = key;
    button.setAttribute("aria-label", "Keterangan " + label);
    const title = document.createElement("span");
    title.textContent = label;
    const value = document.createElement("strong");
    value.textContent = unavailable;
    const detail = document.createElement("small");
    detail.textContent = note;
    const action = document.createElement("em");
    action.textContent = "Keterangan data";
    button.append(title, value, detail, action);
    button.addEventListener("click", () => {
      const panel = $("spDemoDetail");
      if (!panel) return;
      panel.replaceChildren();
      const heading = document.createElement("strong");
      heading.textContent = label + " · belum tersedia";
      const paragraph = document.createElement("p");
      paragraph.textContent = descriptions[key];
      panel.append(heading, paragraph);
    });
    root.append(button);
  });

  const trend = $("spDemoTrend");
  if (trend) {
    trend.replaceChildren();
    const message = document.createElement("p");
    message.className = "sp-demo-empty";
    message.textContent = "Tren belum ditampilkan. Data historis resmi belum terhubung.";
    trend.append(message);
  }

  const breakdown = $("spDemoBreakdown");
  if (breakdown) {
    breakdown.replaceChildren();
    const message = document.createElement("p");
    message.className = "sp-demo-empty";
    message.textContent = "Komposisi belum tersedia sampai inventaris dan kondisi aset diverifikasi.";
    breakdown.append(message);
  }

  const year = $("spDemoYear");
  if (year) {
    year.disabled = true;
    year.replaceChildren();
    const option = document.createElement("option");
    option.value = "";
    option.textContent = "Belum tersedia";
    year.append(option);
  }

  document.querySelectorAll("[data-demo-view]").forEach((button) => {
    button.disabled = true;
    button.setAttribute("aria-disabled", "true");
    button.title = "Menunggu data resmi";
  });

  const detail = $("spDemoDetail");
  if (detail) {
    detail.replaceChildren();
    const heading = document.createElement("strong");
    heading.textContent = "Data resmi belum tersedia";
    const paragraph = document.createElement("p");
    paragraph.textContent = "Ringkasan publik akan diaktifkan setelah agregasi Firestore, validasi, dan pembatasan data sensitif selesai diuji.";
    detail.append(heading, paragraph);
  }

  document.querySelectorAll("[data-facility-filter]").forEach((button) => button.addEventListener("click", () => {
    const category = button.dataset.facilityFilter;
    document.querySelectorAll("[data-facility-filter]").forEach((item) => {
      const active = item === button;
      item.classList.toggle("is-active", active);
      item.setAttribute("aria-pressed", String(active));
    });
    document.querySelectorAll("[data-facility-category]").forEach((card) => {
      card.hidden = category !== "all" && card.dataset.facilityCategory !== category;
    });
  }));
})();
