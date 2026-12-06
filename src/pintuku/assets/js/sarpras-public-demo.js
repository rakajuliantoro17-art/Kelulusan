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

  const loadPublishedSummary = async () => {
    try {
      const response = await fetch("/api/sarpras-data?op=public-summary", { cache: "no-store" });
      const payload = await response.json();
      const data = payload && payload.success ? payload.data : null;
      if (!data || !data.updatedAt) return;
      const number = (value) => Number(value || 0).toLocaleString("id-ID");
      const values = {
        total: number(data.aset),
        health: data.indeksKesehatan == null ? unavailable : Number(data.indeksKesehatan).toLocaleString("id-ID") + "%",
        attention: number(data.perluPenanganan),
        rooms: number(data.ruangan)
      };
      const labels = {
        total: "Jumlah aset terdaftar dalam inventaris resmi.",
        health: "Persentase aset berkondisi baik dari aset yang telah tercatat dalam ringkasan.",
        attention: "Jumlah unit aset yang perlu perbaikan atau tercatat rusak berat.",
        rooms: "Jumlah ruang yang masuk dalam master data fasilitas."
      };
      root.querySelectorAll("[data-kpi]").forEach((button) => {
        const key = button.dataset.kpi;
        const value = button.querySelector("strong");
        const note = button.querySelector("small");
        if (value && Object.prototype.hasOwnProperty.call(values, key)) value.textContent = values[key];
        if (note) note.textContent = "Diperbarui " + new Date(data.updatedAt).toLocaleDateString("id-ID");
        button.setAttribute("aria-label", button.querySelector("span")?.textContent + ": " + (values[key] || unavailable));
        button.onclick = () => {
          const panel = $("spDemoDetail");
          if (!panel) return;
          panel.replaceChildren();
          const heading = document.createElement("strong");
          heading.textContent = (button.querySelector("span")?.textContent || "Indikator") + " · " + (values[key] || unavailable);
          const paragraph = document.createElement("p");
          paragraph.textContent = labels[key] + " Ringkasan dipublikasikan " + new Date(data.updatedAt).toLocaleString("id-ID") + ".";
          panel.append(heading, paragraph);
        };
      });
      const note = $("spDemoDetail");
      if (note) {
        note.replaceChildren();
        const heading = document.createElement("strong");
        heading.textContent = "Ringkasan resmi tersedia";
        const paragraph = document.createElement("p");
        paragraph.textContent = "Data agregat terakhir dipublikasikan " + new Date(data.updatedAt).toLocaleString("id-ID") + ". Rincian identitas aset dan pengguna tidak ditampilkan di portal publik.";
        note.append(heading, paragraph);
      }
      const breakdown = $("spDemoBreakdown");
      if (breakdown) {
        breakdown.replaceChildren();
        [
          ["Kondisi baik", data.baik],
          ["Perlu perbaikan", data.perluPerbaikan],
          ["Rusak berat", data.rusakBerat],
          ["Belum dinilai", data.belumDinilai]
        ].forEach(([label, value]) => {
          const row = document.createElement("p");
          row.className = "sp-demo-empty";
          row.textContent = label + ": " + number(value) + " unit";
          breakdown.append(row);
        });
      }
      const sourceStatus = document.querySelector(".sarpras-public .sp-demo-status b");
      if (sourceStatus) sourceStatus.textContent = "Terhubung · ringkasan resmi terbit";
      const meta = document.querySelectorAll(".sarpras-public .sp-public-meta span");
      if (meta.length >= 3) {
        meta[0].textContent = "Status data resmi: Terverifikasi · agregat Firestore";
        meta[1].textContent = "Pembaruan data resmi: " + new Date(data.updatedAt).toLocaleString("id-ID");
        meta[2].textContent = "Sumber data: Ringkasan publik SARPRASIN";
      }
      const disclaimer = document.querySelector(".sarpras-public .sp-demo-disclaimer");
      if (disclaimer) disclaimer.textContent = "Catatan keterbukaan: indikator menampilkan agregat terakhir yang diterbitkan oleh Admin/Wakasek Sarpras. Rincian identitas aset dan transaksi internal tidak dipublikasikan.";
      const status = document.querySelector(".sarpras-public .sp-note");
      if (status) status.textContent = "Ringkasan publik · diperbarui " + new Date(data.updatedAt).toLocaleString("id-ID");
    } catch (_) {
      // Public page stays truthful and shows unavailable values when the aggregate is offline.
    }
  };
  loadPublishedSummary();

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

  // Keep the public section rail in sync with the section currently in view.
  const publicNav = document.querySelector(".sarpras-public .sd-public-nav");
  if (publicNav && "IntersectionObserver" in window) {
    const navLinks = Array.from(publicNav.querySelectorAll('a[href^="#"]'));
    const observed = navLinks.map((link) => ({
      link,
      target: document.querySelector(link.getAttribute("href"))
    })).filter((item) => item.target);
    const observer = new IntersectionObserver((entries) => {
      const visible = entries.filter((entry) => entry.isIntersecting)
        .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
      if (!visible.length) return;
      const currentId = visible[0].target.id;
      navLinks.forEach((link) => {
        if (link.getAttribute("href") === "#" + currentId) {
          link.setAttribute("aria-current", "location");
        } else {
          link.removeAttribute("aria-current");
        }
      });
    }, { rootMargin: "-18% 0px -68% 0px", threshold: 0 });
    observed.forEach((item) => observer.observe(item.target));
  }
})();