/* SARPRASIN Guru/Siswa — room-scoped Firestore services. */
(() => {
  "use strict";
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const state = { rooms: [], assets: [], reports: [], busy: false };
  const user = window.sarprasAuth && window.sarprasAuth.getSession();
  const number = value => Number(value || 0).toLocaleString("id-ID");

  async function request(op, method = "GET", body = null) {
    const access = await window.sarprasAuth.getAccessToken();
    const response = await fetch("/api/sarpras-data?op=" + encodeURIComponent(op), {
      method,
      headers: {
        Authorization: "Bearer " + access,
        ...(body ? { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() } : {})
      },
      cache: "no-store",
      ...(body ? { body: JSON.stringify(body) } : {})
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || !payload.success) throw new Error(payload.message || "Layanan belum tersedia.");
    return payload;
  }

  const node = (tag, value, className) => {
    const el = document.createElement(tag);
    if (className) el.className = className;
    el.textContent = value == null ? "" : String(value);
    return el;
  };

  function roomLabel(room) {
    return room.namaRuang || room.nama || room.kodeRuang || room.id;
  }

  function populateRoomOptions() {
    const roomOptions = state.rooms.map(room => ({
      value: room.kodeRuang || room.id,
      label: roomLabel(room)
    }));
    const filter = $(".su-filterbar select");
    if (filter) {
      filter.disabled = false;
      filter.replaceChildren(new Option("Semua kategori", ""));
      ["Ruang pembelajaran", "Laboratorium", "Fasilitas umum", "Olahraga"].forEach(label => filter.add(new Option(label, label)));
    }
    const selectors = $(".su-room-picker select");
    const buildingValues = [...new Set(state.rooms.map(room => room.gedung || room.namaGedung || "Area sekolah"))];
    if (selectors[0]) {
      selectors[0].disabled = false;
      selectors[0].replaceChildren(new Option("Semua gedung/area", ""));
      buildingValues.forEach(value => selectors[0].add(new Option(value, value)));
    }
    if (selectors[1]) {
      selectors[1].disabled = false;
      selectors[1].replaceChildren(new Option("Semua ruang", ""));
      roomOptions.forEach(room => selectors[1].add(new Option(room.label, room.value)));
    }
    const reportSelects = $$("#pelaporan select");
    if (reportSelects.length >= 3) {
      const location = reportSelects[2];
      location.disabled = false;
      location.replaceChildren(new Option("Pilih ruang/fasilitas", ""));
      roomOptions.forEach(room => location.add(new Option(room.label, room.value)));
    }
  }

  function renderDirectory() {
    const grid = $(".su-facility-grid");
    if (!grid) return;
    grid.replaceChildren();
    if (!state.rooms.length) {
      grid.append(node("p", "Belum ada ruang yang ditugaskan pada akun ini. Hubungi administrator Sarpras untuk pengaturan akses ruang.", "su-note"));
      return;
    }
    const selectedCategory = $(".su-filterbar select")?.value || "";
    const search = ($(".su-filterbar input")?.value || "").trim().toLowerCase();
    const directoryRooms = state.rooms.filter(room => {
      const type = String(room.kelompok || room.jenis || room.kategori || "").toLowerCase();
      const categoryMatch = !selectedCategory ||
        (selectedCategory === "Ruang pembelajaran" && (type.includes("kelas") || type.includes("pembelajaran"))) ||
        (selectedCategory === "Laboratorium" && (type.includes("lab") || type.includes("laboratorium"))) ||
        (selectedCategory === "Fasilitas umum" && (type.includes("umum") || type.includes("fasilitas"))) ||
        (selectedCategory === "Olahraga" && (type.includes("olahraga") || type.includes("sport")));
      const searchMatch = !search || [roomLabel(room), room.kodeRuang, room.gedung, room.jenis, room.kategori].join(" ").toLowerCase().includes(search);
      return categoryMatch && searchMatch;
    });
    directoryRooms.forEach((room, index) => {
      const card = document.createElement("article");
      card.className = "su-facility-card";
      const art = node("div", String(index + 1).padStart(2, "0"), "su-facility-art is-class");
      const body = document.createElement("div");
      body.className = "su-facility-body";
      body.append(
        node("small", room.jenis || room.kategori || "FASILITAS"),
        node("h3", roomLabel(room)),
        node("p", [room.gedung || room.namaGedung, room.lantai ? "Lantai " + room.lantai : ""].filter(Boolean).join(" · ") || "Lokasi fasilitas sekolah"),
        node("span", "Kode ruang · " + (room.kodeRuang || room.id), "su-meta")
      );
      card.append(art, body);
      grid.append(card);
    });
  }

  function renderInventory() {
    const tbody = $(".su-table tbody");
    if (!tbody) return;
    const selectors = $$(".su-room-picker select");
    const selectedBuilding = selectors[0]?.value || "";
    const selectedRoom = selectors[1]?.value || "";
    const search = ($(".su-filterbar input")?.value || "").trim().toLowerCase();
    const roomCodesInBuilding = new Set(state.rooms
      .filter(room => !selectedBuilding || (room.gedung || room.namaGedung || "Area sekolah") === selectedBuilding)
      .map(room => room.kodeRuang || room.id));
    const rows = state.assets.filter(asset =>
      (!selectedRoom || asset.kodeRuang === selectedRoom) &&
      roomCodesInBuilding.has(asset.kodeRuang) &&
      [asset.namaBarang, asset.kodeBarang, asset.merk, asset.kategori].join(" ").toLowerCase().includes(search)
    );
    tbody.replaceChildren();
    if (!rows.length) {
      const tr = document.createElement("tr");
      const td = node("td", "Belum ada inventaris pada ruang yang dipilih atau data belum diinput.");
      td.colSpan = 4;
      tr.append(td);
      tbody.append(tr);
    } else {
      rows.forEach(asset => {
        const tr = document.createElement("tr");
        [asset.namaBarang || "—", number(asset.jumlah || 1), String(asset.kondisi || "Belum dinilai").replace(/_/g, " "), asset.kodeRuang || "—"]
          .forEach(value => tr.append(node("td", value)));
        tbody.append(tr);
      });
    }
    const stats = $$(".su-inventory-stats b");
    if (stats.length >= 3) {
      const room = state.rooms.find(item => (item.kodeRuang || item.id) === selectedRoom);
      stats[0].textContent = room ? roomLabel(room) : "Semua ruang ditugaskan";
      stats[1].textContent = number(rows.length) + " catatan aset";
      stats[2].textContent = rows.length ? "Data Firestore" : "Belum tersedia";
    }
  }

  function renderReports() {
    const empty = $(".su-tracking-empty");
    if (!empty) return;
    empty.replaceChildren();
    if (!state.reports.length) {
      empty.append(node("div", "◷", "su-empty-icon"), node("h3", "Belum ada laporan pribadi"), node("p", "Laporan yang Anda kirim akan muncul di sini setelah tersimpan."));
      return;
    }
    const heading = node("h3", "Riwayat laporan Anda");
    const list = document.createElement("div");
    list.className = "su-report-history";
    state.reports.sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || ""))).forEach(report => {
      const item = document.createElement("article");
      item.className = "su-report-history-item";
      item.append(
        node("strong", report.kodeTiket || report.id),
        node("span", report.judul || report.namaBarang || "Laporan fasilitas"),
        node("small", (report.status || "BARU") + " · " + (report.createdAt ? new Date(report.createdAt).toLocaleString("id-ID") : ""))
      );
      list.append(item);
    });
    empty.append(heading, list);
  }

  function setStatus(message, error = false) {
    const footer = $(".su-form-footer span");
    if (footer) {
      footer.textContent = message;
      footer.dataset.state = error ? "error" : "success";
    }
  }

  async function submitReport() {
    if (state.busy) return;
    const panel = $("#pelaporan .su-panel");
    const selects = $$("#pelaporan select");
    const title = $('input[type="text"]', panel);
    const description = $("textarea", panel);
    const room = selects[2]?.value || "";
    const category = selects[1]?.value || selects[1]?.selectedOptions[0]?.textContent || "";
    const priorityLabel = (selects[3]?.value || selects[3]?.selectedOptions[0]?.textContent || "Normal").toLowerCase();
    const priority = priorityLabel.includes("mendesak") ? "DARURAT" :
      priorityLabel.includes("perhatian") ? "TINGGI" : "NORMAL";
    if (!room || !title?.value.trim() || !description?.value.trim()) {
      setStatus("Lengkapi kategori, lokasi, judul, dan deskripsi laporan.", true);
      return;
    }
    state.busy = true;
    const button = $("#suSubmitReport");
    if (button) button.disabled = true;
    setStatus("Mengirim laporan ke server…");
    try {
      const payload = await request("", "POST", {
        action: "createMaintenance",
        report: {
          kodeRuang: room,
          judul: title.value.trim(),
          deskripsi: category + " · " + description.value.trim(),
          prioritas: priority.toUpperCase().replace(/[^A-Z_]/g, "_")
        }
      });
      setStatus("Laporan tersimpan. Nomor tiket: " + payload.kodeTiket);
      title.value = "";
      description.value = "";
      await load();
    } catch (error) {
      setStatus(error.message || "Laporan gagal dikirim.", true);
    } finally {
      state.busy = false;
      if (button) button.disabled = false;
    }
  }

  async function load() {
    try {
      const [rooms, assets, reports] = await Promise.all([
        request("rooms"), request("assets"), request("reports")
      ]);
      state.rooms = Array.isArray(rooms.data) ? rooms.data : [];
      state.assets = Array.isArray(assets.data) ? assets.data : [];
      state.reports = Array.isArray(reports.data) ? reports.data : [];
      populateRoomOptions();
      renderDirectory();
      renderInventory();
      renderReports();
      const chip = $(".su-data-state");
      if (chip) chip.textContent = "TERHUBUNG · FIRESTORE";
      const meta = $(".su-hero .sd-heading-meta .sd-chip.is-warning");
      if (meta) {
        meta.textContent = "DATA RUANG TERBATAS SESUAI PENUGASAN";
        meta.classList.remove("is-warning");
      }
    } catch (error) {
      const chip = $(".su-data-state");
      if (chip) chip.textContent = "DATA BELUM TERHUBUNG";
      const empty = $(".su-room-empty");
      if (empty) {
        empty.replaceChildren(node("strong", error.message || "Layanan belum tersedia."));
      }
    }
  }

  $(".su-filterbar input")?.addEventListener("input", () => { renderDirectory(); renderInventory(); });
  $(".su-filterbar select")?.addEventListener("change", renderDirectory);
  $$(".su-room-picker select").forEach((select, index) => select.addEventListener("change", () => {
    if (index === 0) {
      const roomSelect = $(".su-room-picker select")[1];
      if (roomSelect) {
        const selectedBuilding = select.value;
        const available = state.rooms.filter(room => !selectedBuilding || (room.gedung || room.namaGedung || "Area sekolah") === selectedBuilding);
        roomSelect.replaceChildren(new Option("Semua ruang", ""));
        available.forEach(room => roomSelect.add(new Option(roomLabel(room), room.kodeRuang || room.id)));
      }
    }
    renderInventory();
  }));
  $("#suSubmitReport")?.addEventListener("click", submitReport);
  load();
})();
