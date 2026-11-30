/* Ringkasan data Sarpras untuk dashboard operasional dan eksekutif. Tidak menampilkan nilai spreadsheet sebagai HTML. */
(() => {
  "use strict";

  const all = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const element = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const labels = (label) => {
    const translated = window.sarprasI18n && window.sarprasI18n.toEnglish(label);
    return translated ? [label, translated] : [label];
  };
  const formatNumber = (value) => Number(value || 0).toLocaleString("id-ID");
  const formatCurrency = (value) => "Rp " + Number(value || 0).toLocaleString("id-ID");
  const findPanel = (title) => all(".sp-panel").find((node) =>
    labels(title).includes(node.querySelector("h2")?.textContent.trim())
  );
  const findRow = (label) => all(".sp-list-row").find((node) =>
    labels(label).includes(node.querySelector("strong")?.textContent.trim())
  );

  const setKpi = (label, value, note) => {
    const box = all(".sp-kpi").find((node) =>
      labels(label).includes(node.querySelector(".sp-kpi-label")?.textContent.trim())
    );
    if (!box) return;
    const valueNode = box.querySelector(".sp-kpi-value");
    const noteNode = box.querySelector(".sp-kpi-note");
    if (valueNode) valueNode.textContent = value;
    if (note !== undefined && noteNode) noteNode.textContent = note;
  };

  const setRow = (label, value) => {
    const row = findRow(label);
    const valueNode = row && row.querySelector("span");
    if (valueNode) valueNode.textContent = value;
  };

  const makeList = (items, formatter) => {
    const list = element("div", "sp-list");
    if (!items.length) {
      const row = element("div", "sp-list-row");
      row.append(element("strong", null, "Belum ada data"), element("span", null, "—"));
      list.append(row);
      return list;
    }
    items.forEach((item) => {
      const row = element("div", "sp-list-row");
      row.append(element("strong", null, item.label), element("span", null, formatter(item)));
      list.append(row);
    });
    return list;
  };

  const replacePlaceholder = (title, items, formatter) => {
    const panel = findPanel(title);
    const placeholder = panel && panel.querySelector(".sp-placeholder");
    if (placeholder) placeholder.replaceWith(makeList(items, formatter));
  };

  const setDataState = (connected, message) => {
    // Admin inventory has a separate request and owns its connection badge.
    if (document.getElementById("inventoryConnection")) return;
    const badge = all(".sp-preview")[0];
    if (badge) {
      badge.textContent = message;
      badge.classList.toggle("is-connected", connected);
      badge.setAttribute("role", "status");
      badge.setAttribute("aria-live", "polite");
    }
  };

  const setDataNote = (message) => {
    const note = all(".sp-note")[0];
    if (note) note.textContent = message;
  };

  const formatPercent = (value, total) => total ? Math.round(value / total * 1000) / 10 + "%" : "—";
  const validatePayload = (data) => {
    if (!data || data.success !== true || !data.totals || typeof data.totals !== "object") {
      throw new Error(data?.message || "Respons ringkasan Sarpras tidak lengkap.");
    }
    ["by_dana", "by_jenis", "by_tahun", "by_ruang", "activity"].forEach((key) => {
      if (!Array.isArray(data[key])) throw new Error("Data " + key + " tidak tersedia.");
    });
    return data;
  };

  const render = (data) => {
    const totals = data.totals;
    const generated = new Date(data.generated_at);
    const updatedAt = Number.isNaN(generated.getTime())
      ? "waktu pembaruan tidak tercatat"
      : generated.toLocaleString("id-ID");
    const source = data.source || "Google Sheets · Database Sarpras";

    setDataState(true, "TERHUBUNG · GOOGLE SHEETS");
    setDataNote("Sumber: " + source + " · diperbarui " + updatedAt +
      ". Ringkasan hanya memuat data yang tersedia pada tab Aset, Ruangan, dan Log_Aktivitas.");

    // Ringkasan operasional admin.
    setKpi("Total aset", formatNumber(totals.aset), formatNumber(totals.records) + " catatan inventaris");
    setKpi("Ruangan", formatNumber(totals.ruangan), totals.tanpa_ruang
      ? formatNumber(totals.tanpa_ruang) + " unit belum berkode ruang"
      : "Seluruh aset berkode ruang");
    setKpi("Perlu pemeliharaan", formatNumber(totals.perlu_penanganan),
      "Rusak ringan " + formatNumber(totals.rusak_ringan) + " · rusak berat " + formatNumber(totals.rusak_berat));

    const activityPanel = findPanel("Aktivitas terbaru");
    const activityIntro = activityPanel && activityPanel.querySelector(".sp-panel-intro");
    if (activityIntro) activityIntro.textContent = "Lima aktivitas terakhir dari tab Log_Aktivitas.";
    replacePlaceholder("Aktivitas terbaru", data.activity.map((item) => ({
      label: item.aktivitas || "Aktivitas",
      value: [item.waktu, item.pengguna].filter(Boolean).join(" · ") || "Waktu/pengguna tidak tercatat"
    })), (item) => item.value);

    // Indikator eksekutif. Data anggaran dan tren historis tidak dibuat-buat.
    setKpi("Total aset", formatNumber(totals.aset), formatNumber(totals.records) + " catatan inventaris");
    setKpi("Nilai aset tercatat", formatCurrency(totals.nilai));
    setKpi("Indeks kesehatan aset", totals.indeks_kesehatan === null ? "—" : totals.indeks_kesehatan + "%");
    setKpi("Aset perlu penanganan", formatNumber(totals.perlu_penanganan));
    setRow("Kondisi baik", formatNumber(totals.baik));
    setRow("Perlu perbaikan", formatNumber(totals.rusak_ringan));
    setRow("Rusak", formatNumber(totals.rusak_berat));
    setRow("Indeks kelayakan", totals.indeks_kesehatan === null ? "—" : totals.indeks_kesehatan + "%");
    setRow("Nilai aset tercatat", formatCurrency(totals.nilai));
    setRow("Sumber pendanaan", data.by_dana.length
      ? data.by_dana.length + " sumber · terbesar " + data.by_dana[0].label
      : "Belum tercatat pada inventaris");
    setRow("Belanja pemeliharaan", "Belum tersedia pada sumber data");
    setRow("Periode anggaran", "Belum tersedia pada sumber data");

    replacePlaceholder("Komposisi & sebaran aset", [
      ...data.by_jenis.map((item) => ({ label: "Kategori · " + item.label, value: item.value, kind: "unit" })),
      ...data.by_ruang.slice(0, 5).map((item) => ({ label: "Ruang · " + item.label, value: item.value, kind: "unit" })),
      ...data.by_tahun.map((item) => ({ label: "Tahun · " + item.label, value: item.value, kind: "unit" }))
    ], (item) => formatNumber(item.value) + " unit" +
      (item.label.startsWith("Kategori · ") ? " (" + formatPercent(item.value, totals.aset) + ")" : ""));
  };

  const load = async () => {
    setDataState(false, "MEMUAT DATA SARPRAS");
    try {
      const token = await window.sarprasAuth.getAccessToken();
      const response = await fetch("/api/sarpras/summary", {
        headers: { Authorization: "Bearer " + token },
        cache: "no-store"
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || "Data tidak dapat dimuat (HTTP " + response.status + ").");
      render(validatePayload(data));
    } catch (error) {
      setDataState(false, "DATA TIDAK TERSEDIA");
      setDataNote("Ringkasan Sarpras gagal dimuat: " + (error.message || "kesalahan tidak diketahui"));
      setKpi("Total aset", "—", "Data belum tersedia");
      setKpi("Ruangan", "—", "Data belum tersedia");
      setKpi("Perlu pemeliharaan", "—", "Data belum tersedia");
    }
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", load, { once: true });
  } else {
    load();
  }
})();
