"use strict";

/* Non-destructive import from legacy Google Sheets tabs into Firestore. */
const crypto = require("crypto");
const store = require("../lib/sarpras-firestore");
const sheets = require("../lib/sarpras-sheets-read");

const ADMIN = new Set(["admin_sarpras"]);

function send(res, status, payload) {
  res.setHeader("Cache-Control", "no-store, max-age=0");
  res.setHeader("X-Content-Type-Options", "nosniff");
  return res.status(status).json(payload);
}

function actorFrom(req) {
  const secret = String(process.env.SARPRAS_SESSION_SECRET || "");
  const match = typeof req.headers.authorization === "string"
    ? req.headers.authorization.match(/^Bearer\s+([^\s]+)$/i) : null;
  if (!secret || !match) return null;
  const parts = match[1].split(".");
  if (parts.length !== 2) return null;
  const expected = crypto.createHmac("sha256", secret).update(parts[0]).digest();
  let actual;
  try { actual = Buffer.from(parts[1], "base64url"); } catch (_) { return null; }
  if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) return null;
  let payload;
  try { payload = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8")); } catch (_) { return null; }
  if (!payload || !Number.isFinite(payload.exp) || Date.now() / 1000 >= payload.exp ||
      typeof payload.u !== "string" || typeof payload.r !== "string") return null;
  return { username: payload.u, name: payload.n || payload.u, role: payload.r };
}

function normalized(row) {
  return Object.fromEntries(Object.entries(row || {}).map(([key, value]) => [
    String(key).toLowerCase().replace(/[^a-z0-9]/g, ""),
    value
  ]));
}

function value(row, ...keys) {
  const data = normalized(row);
  for (const key of keys) {
    const found = data[String(key).toLowerCase().replace(/[^a-z0-9]/g, "")];
    if (found !== undefined && String(found).trim() !== "") return found;
  }
  return "";
}

function number(value, fallback = 0) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  let raw = String(value || "").trim().replace(/[^0-9,.-]/g, "");
  if (!raw) return fallback;
  if (raw.includes(".") && raw.includes(",")) raw = raw.replace(/\./g, "").replace(",", ".");
  else if (raw.includes(".") && /^-?\d{1,3}(\.\d{3})+$/.test(raw)) raw = raw.replace(/\./g, "");
  else if (raw.includes(",")) raw = raw.replace(",", ".");
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function hash(value) {
  return crypto.createHash("sha256").update(String(value)).digest("hex");
}

function docId(prefix, code, fallback) {
  const raw = String(code || "").trim();
  const slug = raw.replace(/[^A-Za-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 96);
  return slug && slug === raw ? slug : (slug || prefix) + "-" + hash(raw || fallback).slice(0, 12);
}

function condition(value) {
  const text = String(value || "").trim().toLowerCase();
  if (text.includes("baik")) return "BAIK";
  if (text.includes("ringan") || text.includes("perlu perbaikan")) return "PERLU_PERBAIKAN";
  if (text.includes("berat") || text.includes("rusak berat")) return "RUSAK_BERAT";
  return "BELUM_DINILAI";
}

function assetStatus(value) {
  const text = String(value || "").trim().toLowerCase();
  if (text.includes("digabung")) return "DIGABUNG";
  if (text.includes("dihentikan") || text.includes("tidak aktif")) return "DIHENTIKAN";
  return "AKTIF";
}

function mapRoom(row, index, now, actor, batchId) {
  const kodeRuang = String(value(row, "Kode_Ruang", "Kode Ruang", "Kode") || "").trim();
  const namaRuang = String(value(row, "Nama_Ruangan", "Nama Ruangan", "Nama") || "").trim();
  if (!kodeRuang || !namaRuang) return null;
  return {
    id: docId("ROOM", kodeRuang, JSON.stringify(row) + index),
    kodeRuang, namaRuang,
    jenis: String(value(row, "Jenis_Ruangan", "Jenis", "Kategori") || "Fasilitas").trim(),
    gedung: String(value(row, "Gedung", "Nama_Gedung") || "").trim(),
    lantai: String(value(row, "Lantai") || "").trim(),
    kapasitas: number(value(row, "Kapasitas"), 0),
    status: "AKTIF",
    createdAt: now, updatedAt: now, createdBy: actor.username,
    revision: 1, importBatchId: batchId, source: "Google Sheets"
  };
}

function mapAsset(row, index, now, actor, batchId) {
  const namaBarang = String(value(row, "Nama_Barang", "Nama Barang", "Nama_Aset", "Nama") || "").trim();
  const kategori = String(value(row, "Jenis_Barang", "Kategori", "Jenis") || "Belum dikategorikan").trim();
  if (!namaBarang) return null;
  const jumlah = Math.max(1, Math.floor(number(value(row, "Jumlah", "Kuantitas"), 1)));
  const kodeBarang = String(value(row, "Kode_Aset", "Kode_Barang", "Kode Barang", "Kode") || "").trim();
  const nomorSeri = String(value(row, "Nomor_Seri", "Serial_Number", "Nomor Seri") || "").trim();
  const explicitMode = String(value(row, "Tracking_Mode", "Mode_Pencatatan", "Model") || "").toLowerCase();
  const trackingMode = explicitMode.includes("unit") || (jumlah === 1 && nomorSeri) ? "unit" : "group";
  const year = Math.floor(number(value(row, "Tahun", "Tahun_Perolehan"), new Date().getFullYear()));
  const status = assetStatus(value(row, "Status"));
  const id = docId("ASSET", kodeBarang, JSON.stringify(row) + ":" + index);
  return {
    id,
    kodeBarang,
    namaBarang,
    kategori,
    merk: String(value(row, "Merk", "Brand") || "").trim(),
    tipe: String(value(row, "Tipe", "Model") || "").trim(),
    nomorSeri,
    trackingMode: trackingMode === "unit" && jumlah > 1 ? "group" : trackingMode,
    jumlah,
    satuan: String(value(row, "Satuan", "Unit") || "unit").trim(),
    kondisi: condition(value(row, "Kondisi")),
    status,
    kodeRuang: String(value(row, "Kode_Ruang", "Kode Ruang", "Lokasi") || "").trim(),
    tahun: year > 1900 ? year : new Date().getFullYear(),
    nilaiPerolehan: number(value(row, "Nilai", "Nilai_Perolehan", "Harga"), 0),
    sumberDana: String(value(row, "Sumber_Dana", "Sumber Dana") || "").trim(),
    dokumenReferensi: String(value(row, "Dokumen", "Referensi_Dokumen") || "").trim(),
    keterangan: String(value(row, "Keterangan", "Catatan") || "").trim(),
    createdAt: now, updatedAt: now, createdBy: actor.username, updatedBy: actor.username,
    revision: 1, importBatchId: batchId, source: "Google Sheets"
  };
}

async function loadPlan(actor) {
  const [legacyAssets, legacyRooms, legacyLogs, currentAssets, currentRooms, currentLogs] = await Promise.all([
    sheets.readTab("Aset", "A:R"),
    sheets.readTab("Ruangan", "A:E"),
    sheets.readTab("Log_Aktivitas", "A:D"),
    store.listCollection("assets"),
    store.listCollection("rooms"),
    store.listCollection("legacyActivity")
  ]);
  const now = new Date().toISOString();
  const batchId = crypto.randomUUID();
  const existingAssetIds = new Set(currentAssets.map(row => row.id));
  const existingAssetCodes = new Set(currentAssets.map(row => String(row.kodeBarang || "").toLowerCase()).filter(Boolean));
  const existingRoomCodes = new Set(currentRooms.map(row => String(row.kodeRuang || row.id).toLowerCase()));
  const existingLogIds = new Set(currentLogs.map(row => row.id));

  const roomCreates = [];
  const assetCreates = [];
  const logCreates = [];
  const warnings = [];
  const seenRoomCodes = new Set();
  const seenAssetCodes = new Set();
  const seenAssetIds = new Set();

  legacyRooms.forEach((row, index) => {
    const room = mapRoom(row, index, now, actor, batchId);
    if (!room) { warnings.push("Ruangan baris " + (index + 2) + ": kode/nama kosong."); return; }
    const key = room.kodeRuang.toLowerCase();
    if (existingRoomCodes.has(key) || seenRoomCodes.has(key)) return;
    seenRoomCodes.add(key);
    roomCreates.push(room);
  });

  legacyAssets.forEach((row, index) => {
    const asset = mapAsset(row, index, now, actor, batchId);
    if (!asset) { warnings.push("Aset baris " + (index + 2) + ": nama barang kosong."); return; }
    const code = String(asset.kodeBarang || "").toLowerCase();
    if (existingAssetIds.has(asset.id) || seenAssetIds.has(asset.id) || (code && existingAssetCodes.has(code)) || (code && seenAssetCodes.has(code))) return;
    seenAssetIds.add(asset.id);
    if (code) seenAssetCodes.add(code);
    assetCreates.push(asset);
  });

  legacyLogs.forEach((row, index) => {
    const id = hash(JSON.stringify(row) + ":" + index).slice(0, 32);
    if (existingLogIds.has(id)) return;
    logCreates.push({
      id,
      waktu: String(value(row, "Waktu", "Tanggal") || "").trim(),
      pengguna: String(value(row, "Pengguna", "User") || "").trim(),
      aktivitas: String(value(row, "Aktivitas", "Action") || "").trim(),
      detail: String(value(row, "Detail", "Keterangan") || "").trim(),
      importedAt: now, importBatchId: batchId, source: "Log_Aktivitas"
    });
  });

  const roomCodes = new Set([...currentRooms.map(row => String(row.kodeRuang || row.id)), ...roomCreates.map(row => row.kodeRuang)]);
  const unassigned = assetCreates.filter(asset => !asset.kodeRuang || !roomCodes.has(asset.kodeRuang)).length;
  return {
    batchId, now, roomCreates, assetCreates, logCreates, warnings,
    sourceCounts: { rooms: legacyRooms.length, assets: legacyAssets.length, logs: legacyLogs.length },
    existingCounts: { rooms: currentRooms.length, assets: currentAssets.length, logs: currentLogs.length },
    skipped: {
      rooms: legacyRooms.length - roomCreates.length,
      assets: legacyAssets.length - assetCreates.length,
      logs: legacyLogs.length - logCreates.length
    },
    unassignedAssets: unassigned
  };
}

module.exports = async function sarprasMigrate(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return send(res, 405, { success: false, code: "method_not_allowed" });
  }
  const actor = actorFrom(req);
  if (!actor) return send(res, 401, { success: false, code: "session_invalid" });
  if (!ADMIN.has(actor.role)) return send(res, 403, { success: false, code: "forbidden" });
  const body = req.body && typeof req.body === "object" ? req.body : {};
  try {
    const plan = await loadPlan(actor);
    const summary = {
      batchId: plan.batchId,
      dryRun: body.confirm !== true,
      source: plan.sourceCounts,
      existing: plan.existingCounts,
      toImport: { rooms: plan.roomCreates.length, assets: plan.assetCreates.length, logs: plan.logCreates.length },
      skipped: plan.skipped,
      unassignedAssets: plan.unassignedAssets,
      warnings: plan.warnings.slice(0, 30)
    };
    if (body.confirm !== true) return send(res, 200, { success: true, ...summary });

    const writes = [];
    plan.roomCreates.forEach(room => {
      writes.push(store.createWrite("rooms", room.id, room));
      writes.push(store.createWrite("assetEvents", crypto.randomUUID(), {
        action: "ROOM_IMPORTED", entityType: "room", entityId: room.id,
        actor: actor.username, actorRole: actor.role, createdAt: plan.now,
        importBatchId: plan.batchId, source: "Google Sheets"
      }));
    });
    plan.assetCreates.forEach(asset => {
      writes.push(store.createWrite("assets", asset.id, asset));
      writes.push(store.createWrite("assetEvents", crypto.randomUUID(), {
        action: "ASSET_IMPORTED", entityType: "asset", entityId: asset.id,
        actor: actor.username, actorRole: actor.role, createdAt: plan.now,
        importBatchId: plan.batchId, source: "Google Sheets"
      }));
    });
    plan.logCreates.forEach(log => writes.push(store.createWrite("legacyActivity", log.id, log)));

    for (let i = 0; i < writes.length; i += 350) await store.commit(writes.slice(i, i + 350));

    const batch = {
      id: plan.batchId, status: "IMPORTED", createdAt: plan.now, completedAt: new Date().toISOString(),
      createdBy: actor.username, source: "Google Sheets",
      sourceCounts: plan.sourceCounts,
      imported: { rooms: plan.roomCreates.length, assets: plan.assetCreates.length, logs: plan.logCreates.length },
      skipped: plan.skipped, unassignedAssets: plan.unassignedAssets, warnings: plan.warnings.slice(0, 100)
    };
    await store.commit([
      store.createWrite("migrationBatches", plan.batchId, batch),
      store.createWrite("auditLogs", crypto.randomUUID(), {
        action: "LEGACY_SHEETS_MIGRATION_COMPLETED", entityType: "migrationBatch",
        entityId: plan.batchId, actor: actor.username, actorRole: actor.role,
        createdAt: batch.completedAt, details: batch.imported
      })
    ]);
    return send(res, 200, { success: true, ...summary, dryRun: false, imported: batch.imported });
  } catch (error) {
    const code = String(error.code || "sarpras_migration_failed");
    const status = Number(error.status) || (code.includes("not_configured") || code.includes("permission_denied") ? 503 : 400);
    const message = code.includes("not_configured")
      ? "Konfigurasi Google Sheets/Firestore belum lengkap untuk migrasi."
      : code === "firestore_permission_denied"
        ? "Service Account belum memiliki izin menulis ke Firestore."
        : "Migrasi tidak selesai. Data lama tidak dihapus; jalankan dry-run ulang sebelum mencoba kembali.";
    return send(res, status, { success: false, code, message });
  }
};
