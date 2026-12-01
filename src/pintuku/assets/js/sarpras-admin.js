/* SARPRASIN Admin/Staff — Firestore-backed operational workspace.
 * All writes go through the server API; no direct browser writes to Firestore.
 */
(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const state = { assets: [], rooms: [], reports: [], summary: null, busy: false };
  const number = (value) => Number(value || 0).toLocaleString("id-ID");
  const rupiah = (value) => "Rp " + Number(value || 0).toLocaleString("id-ID");
  const idempotencyKey = () => (window.crypto && crypto.randomUUID)
    ? crypto.randomUUID()
    : "sp-" + Date.now() + "-" + Math.random().toString(36).slice(2);

  async function token() {
    if (!window.sarprasAuth) throw new Error("Modul autentikasi belum siap.");
    return window.sarprasAuth.getAccessToken();
  }

  async function apiGet(op) {
    const access = await token();
    const response = await fetch("/api/sarpras-data?op=" + encodeURIComponent(op), {
      headers: { Authorization: "Bearer " + access },
      cache: "no-store"
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || !payload.success) throw new Error(payload.message || "Data tidak dapat dimuat.");
    return payload;
  }

  async function apiPost(action, data) {
    const access = await token();
    const response = await fetch("/api/sarpras-data", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + access,
        "Idempotency-Key": idempotencyKey()
      },
      cache: "no-store",
      body: JSON.stringify({ action, ...data })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || !payload.success) throw new Error(payload.message || "Transaksi tidak berhasil disimpan.");
    return payload;
  }

  function text(tag, value, className) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    node.textContent = value == null ? "" : String(value);
    return node;
  }

  function renderAssets() {
    const body = $("assetRows");
    if (!body) return;
    body.replaceChildren();
    const query = ($("assetSearch")?.value || "").trim().toLowerCase();
    const condition = ($("conditionFilter")?.value || "").toLowerCase();
    const rows = state.assets.filter(asset => {
      const haystack = [asset.kodeBarang, asset.namaBarang, asset.merk, asset.kodeRuang].join(" ").toLowerCase();
      const c = String(asset.kondisi || "").toLowerCase();
      const conditionMatch = !condition ||
        (condition === "baik" && c === "baik") ||
        (condition === "perbaikan" && ["perlu_perbaikan", "rusak_ringan"].includes(c)) ||
        (condition === "rusak" && c === "rusak_berat") ||
        (condition === "lain" && !["baik", "perlu_perbaikan", "rusak_ringan", "rusak_berat"].includes(c));
      return haystack.includes(query) && conditionMatch;
    }).sort((a, b) => String(a.kodeBarang || a.id).localeCompare(String(b.kodeBarang || b.id), "id", { numeric: true }));

    if (!rows.length) {
      const tr = document.createElement("tr");
      const td = text("td", state.assets.length ? "Tidak ada aset yang sesuai filter." : "Belum ada data aset di Firestore.");
      td.colSpan = 9;
      tr.append(td);
      body.append(tr);
    } else {
      rows.forEach(asset => {
        const tr = document.createElement("tr");
        [
          asset.kodeBarang || asset.id,
          asset.namaBarang || "—",
          asset.merk || "—",
          number(asset.jumlah || 1),
          String(asset.kondisi || "BELUM_DINILAI").replace(/_/g, " "),
          asset.kodeRuang || "—",
          asset.tahun || "—",
          rupiah(asset.nilaiPerolehan || asset.nilai || 0),
          asset.status || "AKTIF"
        ].forEach(value => {
          const td = text("td", value);
          tr.append(td);
        });
        body.append(tr);
      });
    }
    const count = $("assetCount");
    if (count) count.textContent = number(rows.length) + " dari " + number(state.assets.length) + " catatan";
    const foot = $("assetFoot");
    if (foot) foot.textContent = "Sumber utama: Firestore · " + number(state.assets.length) + " catatan aset · data tidak dihapus permanen.";
  }

  function populateRoomFields() {
    document.querySelectorAll('[data-preview-form="registrasi aset"] input[name="lokasi"]').forEach(input => {
      const select = document.createElement("select");
      select.name = "lokasi";
      select.required = true;
      select.append(new Option("Pilih ruang", ""));
      state.rooms.forEach(room => select.add(new Option(room.namaRuang || room.kodeRuang, room.kodeRuang || room.id)));
      input.replaceWith(select);
    });
    document.querySelectorAll('[data-preview-form="pembelian"] select[name="lokasi"]').forEach(select => {
      select.replaceChildren(new Option("Belum ditentukan", ""));
      state.rooms.forEach(room => select.add(new Option(room.namaRuang || room.kodeRuang, room.kodeRuang || room.id)));
    });
    document.querySelectorAll('[data-preview-form="mutasi"] input[name="tujuan"]').forEach(input => {
      const select = document.createElement("select");
      select.name = "tujuan";
      select.required = true;
      select.append(new Option("Pilih ruang tujuan", ""));
      state.rooms.forEach(room => select.add(new Option(room.namaRuang || room.kodeRuang, room.kodeRuang || room.id)));
      input.replaceWith(select);
    });
  }

  function renderSummary() {
    const t = state.summary && state.summary.totals;
    if (!t) return;
    const cards = Array.from(document.querySelectorAll(".sp-admin-kpis .sp-kpi"));
    const values = [number(t.aset), number(t.ruangan), number(t.perluPenanganan), number(t.totalPengadaan)];
    const notes = [
      "Unit aset dalam inventaris aktif",
      "Master lokasi/ruangan",
      "Perlu perbaikan atau rusak berat",
      "Catatan pengadaan tersimpan"
    ];
    cards.forEach((card, index) => {
      const value = card.querySelector(".sp-kpi-value");
      const note = card.querySelector(".sp-kpi-note");
      if (value) value.textContent = values[index] || "0";
      if (note) note.textContent = notes[index] || "";
    });
  }

  function renderHistory(payload) {
    const root = $("activityList");
    if (!root) return;
    root.replaceChildren();
    const rows = [
      ...(payload.data && payload.data.events || []),
      ...(payload.data && payload.data.legacy || []).map(item => ({
        action: item.aktivitas, actorName: item.pengguna, createdAt: item.waktu, reason: item.detail
      }))
    ].sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || ""))).slice(0, 12);
    if (!rows.length) {
      root.append(text("div", "Belum ada aktivitas transaksi di Firestore."));
      return;
    }
    rows.forEach(event => {
      const item = document.createElement("div");
      item.className = "sp-admin-activity-item";
      item.append(
        text("strong", String(event.action || "Aktivitas").replace(/_/g, " ")),
        text("span", (event.actorName || event.actor || "Pengguna") + " · " + (event.actorRole || "")),
        text("small", (event.createdAt ? new Date(event.createdAt).toLocaleString("id-ID") : "") +
          (event.reason ? " · " + event.reason : ""))
      );
      root.append(item);
    });
  }

  function renderMaintenanceQueue() {
    const root = $("maintenanceQueue");
    if (!root) return;
    root.replaceChildren();
    const rows = state.reports.slice().sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
    if (!rows.length) {
      root.append(text("div", "Belum ada tiket pemeliharaan atau laporan kerusakan."));
      return;
    }
    rows.forEach(ticket => {
      const item = document.createElement("article");
      item.className = "sp-admin-activity-item";
      const heading = text("strong", (ticket.kodeTiket || ticket.id) + " · " + (ticket.judul || "Laporan fasilitas"));
      const meta = text("small", (ticket.kodeRuang || "Ruang tidak diketahui") + " · " +
        (ticket.prioritas || "NORMAL") + " · " +
        (ticket.createdAt ? new Date(ticket.createdAt).toLocaleString("id-ID") : ""));
      const controls = document.createElement("div");
      controls.className = "sp-admin-form-actions";
      const select = document.createElement("select");
      ["BARU", "VERIFIKASI", "DIJADWALKAN", "DALAM_PENANGANAN", "SELESAI", "DITOLAK"].forEach(status => {
        select.add(new Option(status.replace(/_/g, " "), status));
      });
      select.value = ticket.status || "BARU";
      const note = document.createElement("input");
      note.type = "text";
      note.placeholder = "Catatan petugas / hasil tindak lanjut";
      note.value = ticket.catatanPetugas || "";
      const save = text("button", "Perbarui status", "sp-admin-button");
      save.type = "button";
      save.addEventListener("click", async () => {
        save.disabled = true;
        try {
          await apiPost("updateMaintenance", {
            id: ticket.id,
            revision: ticket.revision || 1,
            status: select.value,
            catatan: note.value,
            reason: "Pembaruan status tiket pemeliharaan"
          });
          await refresh();
        } catch (error) {
          save.disabled = false;
          note.value = (note.value ? note.value + " · " : "") + (error.message || "Gagal memperbarui");
        }
      });
      controls.append(select, note, save);
      item.append(heading, meta, controls);
      root.append(item);
    });
  }

  async function refresh() {
    const badge = $("inventoryConnection");
    if (badge) badge.textContent = "MENGHUBUNGKAN FIRESTORE";
    try {
      const [assets, summary, history, rooms, reports] = await Promise.all([
        apiGet("assets"), apiGet("summary"), apiGet("history"), apiGet("rooms"), apiGet("reports")
      ]);
      state.assets = Array.isArray(assets.data) ? assets.data : [];
      state.rooms = Array.isArray(rooms.data) ? rooms.data : [];
      state.reports = Array.isArray(reports.data) ? reports.data : [];
      state.summary = summary;
      populateRoomFields();
      renderAssets();
      renderSummary();
      renderHistory(history);
      renderMaintenanceQueue();
      if (badge) badge.textContent = "TERHUBUNG · FIRESTORE";
    } catch (error) {
      if (badge) badge.textContent = "DATA BELUM TERHUBUNG";
      const body = $("assetRows");
      if (body) {
        body.replaceChildren();
        const tr = document.createElement("tr");
        const td = text("td", error.message || "Gagal memuat data Firestore.");
        td.colSpan = 9;
        tr.append(td);
        body.append(tr);
      }
      const foot = $("assetFoot");
      if (foot) foot.textContent = "Periksa konfigurasi Firebase dan izin Service Account.";
    }
  }

  function formValues(form) {
    return Object.fromEntries(new FormData(form).entries());
  }

  function findAsset(value) {
    const needle = String(value || "").trim().toLowerCase();
    return state.assets.find(asset =>
      String(asset.id).toLowerCase() === needle ||
      String(asset.kodeBarang || "").toLowerCase() === needle ||
      String(asset.namaBarang || "").toLowerCase() === needle
    );
  }

  function showResult(form, message, failed = false) {
    const output = form.querySelector("output");
    if (output) {
      output.textContent = message;
      output.dataset.state = failed ? "error" : "success";
    }
  }

  async function submitForm(form) {
    if (state.busy) return;
    const kind = form.dataset.previewForm;
    const values = formValues(form);
    state.busy = true;
    const button = form.querySelector('button[type="submit"]');
    if (button) button.disabled = true;
    showResult(form, "Memvalidasi dan menyimpan transaksi…");
    try {
      if (kind === "registrasi aset") {
        const model = String(values.model || "").toLowerCase();
        const trackingMode = model.startsWith("per unit") ? "unit" : "group";
        const conditionMap = {
          "baik": "BAIK",
          "perlu perbaikan": "PERLU_PERBAIKAN",
          "rusak berat": "RUSAK_BERAT",
          "belum diperiksa": "BELUM_DINILAI"
        };
        const quantity = Number(values.jumlah || 1);
        if (trackingMode === "unit" && quantity !== 1) {
          throw new Error("Model per unit harus dicatat satu aset per satu identitas. Untuk jumlah lebih dari satu, pilih model per kelompok.");
        }
        const result = await apiPost("createAsset", {
          asset: {
            namaBarang: values.nama,
            kodeBarang: values.kode,
            kategori: values.kategori,
            trackingMode,
            jumlah: quantity,
            satuan: values.satuan,
            merk: values.merk,
            nomorSeri: values.serial,
            tahun: Number(values.tahun),
            kondisi: conditionMap[String(values.kondisi || "").toLowerCase()] || "BELUM_DINILAI",
            kodeRuang: values.lokasi,
            sumberDana: values.sumber,
            nilaiPerolehan: Number(values.nilai || 0),
            dokumenReferensi: values.dokumen
          },
          reason: values.dokumen || "Registrasi aset baru"
        });
        showResult(form, "Aset tersimpan. ID: " + result.id);
      } else if (kind === "lokasi") {
        const result = await apiPost("createRoom", {
          room: { kodeRuang: values.kode, namaRuang: values.nama, jenis: values.jenis, kapasitas: values.kapasitas }
        });
        showResult(form, "Master ruang tersimpan: " + result.id);
      } else if (kind === "pembelian") {
        const quantityText = String(values.jumlah || "1");
        const quantity = Number((quantityText.match(/[0-9]+/) || [1])[0]);
        const unitPrice = Number(values.harga || 0);
        const purchasePayload = {
          nama: values.barang,
          tanggal: values.tanggal,
          sumberDana: values.dana,
          nomorDokumen: values.nomor,
          nilai: unitPrice * quantity,
          jumlah: quantity,
          hargaSatuan: unitPrice,
          penyedia: values.pemasok,
          rekening: values.rekening,
          lokasi: values.lokasi,
          dokumen: values.dokumen
        };
        const requestBody = { purchase: purchasePayload, reason: "Pencatatan pembelian/pengadaan" };
        if (values.lokasi && values.kategori) {
          const trackingMode = String(values.model || "").toLowerCase().startsWith("per unit") ? "unit" : "group";
          if (trackingMode === "unit" && quantity !== 1) throw new Error("Model per unit harus satu baris per identitas. Pilih per kelompok untuk kuantitas lebih dari satu.");
          requestBody.asset = {
            namaBarang: values.barang,
            kategori: values.kategori,
            trackingMode,
            jumlah: quantity,
            kodeRuang: values.lokasi,
            kondisi: "BELUM_DINILAI",
            nilaiPerolehan: unitPrice * quantity,
            tahun: values.tanggal ? new Date(values.tanggal).getFullYear() : new Date().getFullYear(),
            sumberDana: values.dana,
            dokumenReferensi: values.dokumen
          };
        }
        const result = await apiPost("createPurchase", requestBody);
        showResult(form, "Pengadaan tersimpan. ID: " + result.id +
          (result.assetIds && result.assetIds.length ? " · aset dibuat: " + result.assetIds.length : " · aset belum diregistrasi karena lokasi/kategori belum dipilih."));
      } else if (kind === "mutasi") {
        const asset = findAsset(values.aset);
        if (!asset) throw new Error("Aset tidak ditemukan. Gunakan kode aset atau nama yang persis.");
        const result = await apiPost("moveAsset", {
          assetId: asset.id,
          revision: asset.revision || 1,
          jumlah: Number(values.jumlah || asset.jumlah || 1),
          kodeRuangTujuan: values.tujuan,
          reason: values.alasan || ("Mutasi dari " + values.asal)
        });
        showResult(form, "Mutasi tersimpan. Referensi: " + result.movementId);
      } else if (kind === "pemeliharaan") {
        const asset = findAsset(values.aset);
        if (!asset) throw new Error("Aset tidak ditemukan. Gunakan kode aset atau nama yang persis.");
        const result = await apiPost("createMaintenance", {
          report: {
            assetId: asset.id,
            kodeRuang: asset.kodeRuang,
            judul: values.tindakan || asset.namaBarang,
            deskripsi: values.catatan || "Pemeriksaan kondisi aset.",
            tindakan: values.tindakan,
            biaya: Number(values.biaya || 0),
            prioritas: values.prioritas
          }
        });
        showResult(form, "Tiket pemeliharaan dibuat: " + result.kodeTiket);
      } else if (kind === "usulan status aset") {
        const asset = findAsset(values.aset);
        if (!asset) throw new Error("Aset tidak ditemukan. Gunakan kode aset atau nama yang persis.");
        const statusMap = {
          "Dalam perbaikan": "DALAM_PERBAIKAN",
          "Tidak ditemukan — perlu verifikasi": "PERLU_VERIFIKASI_KEBERADAAN",
          "Rusak berat — perlu penilaian": "RUSAK_BERAT_PERLU_PENILAIAN",
          "Usulan penghentian penggunaan": "USULAN_PENGHENTIAN",
          "Usulan penghapusan sesuai prosedur": "USULAN_PENGHAPUSAN"
        };
        const nextStatus = statusMap[values.status] || "PERLU_VERIFIKASI_KEBERADAAN";
        const patch = { status: nextStatus };
        if (nextStatus === "DALAM_PERBAIKAN") patch.kondisi = "PERLU_PERBAIKAN";
        if (nextStatus === "RUSAK_BERAT_PERLU_PENILAIAN") patch.kondisi = "RUSAK_BERAT";
        const result = await apiPost("updateAsset", {
          id: asset.id,
          revision: asset.revision || 1,
          patch,
          reason: [values.alasan, values.dokumen].filter(Boolean).join(" · ")
        });
        showResult(form, "Usulan status tersimpan sebagai riwayat. Revisi: " + result.revision);
      } else {
        showResult(form, "Bagian ini belum diaktifkan sebagai transaksi. Tidak ada data yang dikirim.", true);
        return;
      }
      await refresh();
      form.reset();
    } catch (error) {
      showResult(form, error.message || "Transaksi gagal.", true);
    } finally {
      state.busy = false;
      if (button) button.disabled = false;
    }
  }

  document.querySelectorAll("form[data-preview-form]").forEach(form => {
    const kind = form.dataset.previewForm;
    if (["registrasi aset", "lokasi", "pembelian", "mutasi", "pemeliharaan", "usulan status aset"].includes(kind)) {
      form.addEventListener("submit", event => {
        event.preventDefault();
        submitForm(form);
      });
      const button = form.querySelector('button[type="submit"]');
      if (button) button.textContent = ({
        "registrasi aset": "Simpan aset",
        "lokasi": "Simpan master ruang",
        "pembelian": "Simpan pengadaan",
        "mutasi": "Simpan mutasi",
        "pemeliharaan": "Buat tiket pemeliharaan",
        "usulan status aset": "Simpan usulan status"
      })[kind];
    } else {
      form.addEventListener("submit", event => {
        event.preventDefault();
        showResult(form, "Belum diaktifkan. Formulir ini masih berupa pratinjau dan tidak menyimpan data.", true);
      });
    }
  });

  $("assetSearch")?.addEventListener("input", renderAssets);
  $("conditionFilter")?.addEventListener("change", renderAssets);
  refresh();

  $("syncSheetsButton")?.addEventListener("click", async event => {
    const button = event.currentTarget;
    button.disabled = true;
    const original = button.textContent;
    button.textContent = "Menyinkronkan…";
    try {
      const access = await token();
      const response = await fetch("/api/sarpras-sync", {
        method: "POST",
        headers: { Authorization: "Bearer " + access },
        cache: "no-store"
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.success) throw new Error(payload.message || "Sinkronisasi belum berhasil.");
      button.textContent = "Tersinkron · " + number(payload.appended) + " baris baru";
    } catch (error) {
      button.textContent = error.message || "Sinkronisasi gagal";
    } finally {
      button.disabled = false;
      if (button.textContent.startsWith("Tersinkron")) setTimeout(() => { button.textContent = original; }, 3500);
    }
  });

  const migrationDryRun = $("legacyMigrationDryRun");
  const migrationConfirm = $("legacyMigrationConfirm");
  const migrationOutput = $("legacyMigrationOutput");
  const role = window.sarprasAuth && window.sarprasAuth.getRole();
  if (role !== "admin_sarpras") {
    if (migrationDryRun) migrationDryRun.hidden = true;
    if (migrationConfirm) migrationConfirm.hidden = true;
  }
  async function runLegacyMigration(confirm = false) {
    const button = confirm ? migrationConfirm : migrationDryRun;
    if (!button) return;
    button.disabled = true;
    const original = button.textContent;
    button.textContent = confirm ? "Mengimpor…" : "Menganalisis…";
    try {
      const access = await token();
      const response = await fetch("/api/sarpras-migrate", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + access },
        cache: "no-store",
        body: JSON.stringify(confirm ? { confirm: true } : { dryRun: true })
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.success) throw new Error(payload.message || "Migrasi belum dapat dijalankan.");
      const counts = payload.toImport || payload.imported || {};
      const lines = [
        (confirm ? "Impor selesai." : "Hasil dry-run — belum ada data yang ditulis."),
        "Ruangan: " + number(counts.rooms) + " · Aset: " + number(counts.assets) + " · Log: " + number(counts.logs),
        "Dilewati karena sudah ada/tidak valid: aset " + number(payload.skipped && payload.skipped.assets) +
          " · ruangan " + number(payload.skipped && payload.skipped.rooms),
        "Aset tanpa ruang terpetakan: " + number(payload.unassignedAssets)
      ];
      if (payload.warnings && payload.warnings.length) lines.push("Peringatan: " + payload.warnings.slice(0, 3).join(" | "));
      if (migrationOutput) migrationOutput.textContent = lines.join("\n");
      if (migrationConfirm) migrationConfirm.disabled = confirm || !(counts.rooms || counts.assets || counts.logs);
      if (confirm) await refresh();
    } catch (error) {
      if (migrationOutput) migrationOutput.textContent = error.message || "Migrasi gagal.";
      if (migrationConfirm) migrationConfirm.disabled = true;
    } finally {
      button.disabled = false;
      button.textContent = original;
    }
  }
  migrationDryRun?.addEventListener("click", () => runLegacyMigration(false));
  migrationConfirm?.addEventListener("click", () => runLegacyMigration(true));
})();