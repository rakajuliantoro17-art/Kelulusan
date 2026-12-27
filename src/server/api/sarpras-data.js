"use strict";

/* SARPRASIN Hybrid API.
 * All Firestore access is server-side. Browser sessions are HMAC-signed by
 * sarpras-auth.js; authorization is re-evaluated for every request.
 */
const crypto = require("crypto");
const store = require("../lib/sarpras-firestore");

const STAFF = new Set(["admin_sarpras", "staff_sarpras", "arsiparis"]);
const EXEC = new Set(["admin_sarpras", "wakasek_sarpras", "principal"]);
const READ_ALL = new Set([...STAFF, ...EXEC]);
const ROOM_USERS = new Set(["operator", "teacher", "homeroom_teacher", "student"]);
const MAINTENANCE_STATES = new Set(["BARU", "VERIFIKASI", "DIJADWALKAN", "DALAM_PENANGANAN", "SELESAI", "DITOLAK"]);
const ASSET_CONDITIONS = new Set(["BAIK", "PERLU_PERBAIKAN", "RUSAK_BERAT", "BELUM_DINILAI"]);
const ASSET_STATUSES = new Set(["AKTIF", "DALAM_PERBAIKAN", "PERLU_VERIFIKASI_KEBERADAAN", "RUSAK_BERAT_PERLU_PENILAIAN", "USULAN_PENGHENTIAN", "USULAN_PENGHAPUSAN", "DIGABUNG", "DIHENTIKAN"]);
const PUBLISH_ROLES = new Set(["admin_sarpras", "wakasek_sarpras"]);
const TRACKING = new Set(["unit", "group"]);

function send(res, status, body) {
  res.setHeader("Cache-Control", "no-store, max-age=0");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "same-origin");
  return res.status(status).json(body);
}

function bearer(req) {
  const value = req.headers && req.headers.authorization;
  const match = typeof value === "string" ? value.match(/^Bearer\s+([^\s]+)$/i) : null;
  return match ? match[1] : "";
}

function sessionFrom(req) {
  const secret = String(process.env.SARPRAS_SESSION_SECRET || "");
  if (!secret) return null;
  const parts = bearer(req).split(".");
  if (parts.length !== 2) return null;
  const expected = crypto.createHmac("sha256", secret).update(parts[0]).digest();
  let actual;
  try { actual = Buffer.from(parts[1], "base64url"); } catch (_) { return null; }
  if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) return null;
  let data;
  try { data = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8")); } catch (_) { return null; }
  if (!data || !Number.isFinite(data.exp) || Date.now() / 1000 >= data.exp ||
      typeof data.u !== "string" || typeof data.n !== "string" || typeof data.r !== "string") return null;
  return { username: data.u, name: data.n, role: data.r, rooms: Array.isArray(data.rooms) ? data.rooms : [] };
}

function requireRoles(actor, roles) {
  if (!actor) throw apiError("session_invalid", 401);
  if (!roles.has(actor.role)) throw apiError("forbidden", 403);
}

function apiError(code, status = 400, message = "") {
  return Object.assign(new Error(message || code), { code, status });
}

function cleanText(value, max = 200) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function validId(value) {
  return typeof value === "string" && /^[A-Za-z0-9_-]{1,120}$/.test(value);
}

function idempotencyId(req, body) {
  const raw = cleanText(req.headers["idempotency-key"] || body.idempotencyKey || "", 160);
  if (!raw) throw apiError("idempotency_key_required", 400);
  return crypto.createHash("sha256").update(raw).digest("hex");
}

function eventRecord(actor, action, entityType, entityId, before, after, reason, requestId) {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    action,
    entityType,
    entityId,
    actor: actor.username,
    actorName: actor.name,
    actorRole: actor.role,
    reason: cleanText(reason, 500),
    before: before || null,
    after: after || null,
    requestId,
    createdAt: now
  };
}

function commonWrites(actor, event, requestId, result) {
  const audit = {
    id: crypto.randomUUID(),
    eventId: event.id,
    action: event.action,
    entityType: event.entityType,
    entityId: event.entityId,
    actor: actor.username,
    actorName: actor.name,
    actorRole: actor.role,
    reason: event.reason,
    requestId,
    createdAt: event.createdAt
  };
  const outbox = {
    id: crypto.randomUUID(),
    eventId: event.id,
    entityType: event.entityType,
    entityId: event.entityId,
    action: event.action,
    payload: event.after || {},
    actor: actor.username,
    actorName: actor.name,
    actorRole: actor.role,
    reason: event.reason,
    status: "PENDING",
    attempts: 0,
    createdAt: event.createdAt
  };
  return [
    store.createWrite("assetEvents", event.id, event),
    store.createWrite("auditLogs", audit.id, audit),
    store.createWrite("syncOutbox", outbox.id, outbox)
  ];
}

async function commitIdempotent(req, body, writes, response) {
  const key = idempotencyId(req, body);
  const existing = await store.getDocument("idempotency", key);
  if (existing) return { replay: true, response: existing.response || response };
  const record = { id: key, response, createdAt: new Date().toISOString() };
  writes.push(store.createWrite("idempotency", key, record));
  try {
    await store.commit(writes);
    return { replay: false, response };
  } catch (error) {
    if (error.code === "revision_conflict") {
      const raced = await store.getDocument("idempotency", key);
      if (raced) return { replay: true, response: raced.response || response };
    }
    throw error;
  }
}

function assetPublicView(asset) {
  return {
    id: asset.id,
    namaBarang: asset.namaBarang || "",
    kategori: asset.kategori || "",
    kodeRuang: asset.kodeRuang || "",
    jumlah: Number(asset.jumlah) || 1,
    kondisi: asset.kondisi || "BELUM_DINILAI",
    status: asset.status || "AKTIF"
  };
}

async function getAssets(actor) {
  const rows = await store.listCollection("assets");
  const visible = READ_ALL.has(actor.role)
    ? rows
    : rows.filter(row => actor.rooms.includes(String(row.kodeRuang || "")));
  return READ_ALL.has(actor.role) ? visible : visible.map(assetPublicView);
}

async function getRooms(actor) {
  const rows = await store.listCollection("rooms");
  return READ_ALL.has(actor.role)
    ? rows
    : rows.filter(row => actor.rooms.includes(String(row.kodeRuang || row.id || "")))
      .map(row => ({ id: row.id, kodeRuang: row.kodeRuang || row.id, namaRuang: row.namaRuang || row.nama || "", gedung: row.gedung || "" }));
}

async function getSummary(actor) {
  const [assets, rooms, maintenance, purchases, events, legacy] = await Promise.all([
    store.listCollection("assets"), store.listCollection("rooms"),
    store.listCollection("maintenance"), store.listCollection("purchases"),
    store.listCollection("assetEvents"), store.listCollection("legacyActivity")
  ]);
  const active = assets.filter(a => String(a.status || "AKTIF").toUpperCase() !== "DIGABUNG" &&
    String(a.status || "AKTIF").toUpperCase() !== "DIHENTIKAN");
  const qty = a => Math.max(0, Number(a.jumlah) || 1);
  const totals = active.reduce((out, a) => {
    out.aset += qty(a);
    out.nilai += Number(a.nilaiPerolehan || a.nilai || 0);
    if (!String(a.kodeRuang || "").trim()) out.tanpaRuang += qty(a);
    const condition = String(a.kondisi || "BELUM_DINILAI").toUpperCase();
    if (condition === "BAIK") out.baik += qty(a);
    else if (condition === "PERLU_PERBAIKAN" || condition === "RUSAK_RINGAN") out.perluPerbaikan += qty(a);
    else if (condition === "RUSAK_BERAT") out.rusakBerat += qty(a);
    else out.belumDinilai += qty(a);
    return out;
  }, { aset: 0, nilai: 0, baik: 0, perluPerbaikan: 0, rusakBerat: 0, belumDinilai: 0, tanpaRuang: 0 });
  const openMaintenance = maintenance.filter(m => !["SELESAI", "DITOLAK"].includes(String(m.status || "BARU").toUpperCase()));
  const maintenanceEstimate = maintenance.reduce((sum, item) => sum + Math.max(0, Number(item.biaya) || 0), 0);
  const group = (field, measure) => {
    const values = new Map();
    active.forEach(asset => {
      const label = cleanText(asset[field], 100) || "Tidak diisi";
      values.set(label, (values.get(label) || 0) + measure(asset));
    });
    return [...values.entries()].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
  };
  const by_jenis = group("kategori", qty);
  const by_ruang = group("kodeRuang", qty);
  const by_tahun = group("tahun", qty).sort((a, b) => String(b.label).localeCompare(String(a.label)));
  const by_dana = group("sumberDana", asset => Number(asset.nilaiPerolehan || asset.nilai || 0));
  const activity = [
    ...events.map(event => ({
      sortAt: event.createdAt || "", waktu: event.createdAt || "",
      pengguna: event.actorName || event.actor || "",
      aktivitas: event.action || "", detail: event.reason || ""
    })),
    ...legacy.map(item => ({
      sortAt: Number.isFinite(Date.parse(item.waktu || "")) ? new Date(item.waktu).toISOString() : String(item.waktu || ""),
      waktu: item.waktu || "", pengguna: item.pengguna || "",
      aktivitas: item.aktivitas || "", detail: item.detail || ""
    }))
  ].sort((a, b) => String(b.sortAt).localeCompare(String(a.sortAt)))
    .slice(0, 10).map(({ sortAt, ...item }) => item);
  return {
    generatedAt: new Date().toISOString(),
    totals: {
      ...totals,
      ruangan: rooms.length,
      perluPenanganan: totals.perluPerbaikan + totals.rusakBerat,
      indeksKesehatan: totals.aset ? Math.round(totals.baik / totals.aset * 1000) / 10 : null,
      tiketTerbuka: openMaintenance.length,
      totalPengadaan: purchases.length,
      estimasiPemeliharaan: maintenanceEstimate,
      records: active.length,
      nilai: totals.nilai,
      rusak_ringan: totals.perluPerbaikan,
      rusak_berat: totals.rusakBerat,
      perlu_penanganan: totals.perluPerbaikan + totals.rusakBerat,
      indeks_kesehatan: totals.aset ? Math.round(totals.baik / totals.aset * 1000) / 10 : null
    },
    by_jenis, by_ruang, by_tahun, by_dana, activity
  };
}

async function listReports(actor) {
  const rows = await store.listCollection("maintenance");
  return STAFF.has(actor.role) || EXEC.has(actor.role)
    ? rows
    : rows.filter(row => row.pelapor === actor.username);
}

async function ensureRoomExists(kodeRuang) {
  const rooms = await store.listCollection("rooms");
  const exists = rooms.some(room => String(room.kodeRuang || room.id || "") === String(kodeRuang));
  if (!exists) throw apiError("room_not_found", 400, "Kode ruang belum terdaftar pada master lokasi.");
}

function validateAsset(input) {
  const namaBarang = cleanText(input.namaBarang, 160);
  const kodeRuang = cleanText(input.kodeRuang, 80);
  const kategori = cleanText(input.kategori, 100);
  const trackingMode = String(input.trackingMode || "group").toLowerCase();
  const jumlah = Number(input.jumlah);
  const nilaiPerolehan = Number(input.nilaiPerolehan ?? input.nilai ?? 0);
  const tahun = Number(input.tahun || new Date().getFullYear());
  const kondisi = String(input.kondisi || "BELUM_DINILAI").toUpperCase();
  if (!namaBarang || !kodeRuang || !kategori) throw apiError("asset_required_fields");
  if (!TRACKING.has(trackingMode)) throw apiError("invalid_tracking_mode");
  if (!Number.isSafeInteger(jumlah) || jumlah < 1 || jumlah > 100000) throw apiError("invalid_asset_quantity");
  if (!Number.isFinite(nilaiPerolehan) || nilaiPerolehan < 0) throw apiError("invalid_asset_value");
  if (!Number.isInteger(tahun) || tahun < 1900 || tahun > new Date().getFullYear() + 1) throw apiError("invalid_asset_year");
  if (!ASSET_CONDITIONS.has(kondisi)) throw apiError("invalid_asset_condition");
  if (trackingMode === "unit" && jumlah !== 1) throw apiError("unit_asset_quantity_must_be_one");
  return {
    namaBarang, kodeRuang, kategori, trackingMode, jumlah, nilaiPerolehan, tahun, kondisi,
    kodeBarang: cleanText(input.kodeBarang, 100),
    merk: cleanText(input.merk, 120),
    nomorSeri: cleanText(input.nomorSeri, 120),
    satuan: cleanText(input.satuan || "unit", 40),
    sumberDana: cleanText(input.sumberDana, 100),
    dokumenReferensi: cleanText(input.dokumenReferensi, 300),
    status: "AKTIF",
    revision: 1
  };
}

async function createAsset(req, actor, body) {
  requireRoles(actor, STAFF);
  const data = validateAsset(body.asset || body);
  await ensureRoomExists(data.kodeRuang);
  if (data.kodeBarang) {
    const current = await store.listCollection("assets");
    if (current.some(asset => String(asset.kodeBarang || "").toLowerCase() === data.kodeBarang.toLowerCase())) {
      throw apiError("duplicate_asset_code", 409);
    }
  }
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const asset = { id, ...data, createdAt: now, updatedAt: now, createdBy: actor.username, updatedBy: actor.username };
  const event = eventRecord(actor, "ASSET_CREATED", "asset", id, null, asset, body.reason, id);
  const result = { success: true, id, asset };
  const writes = [
    store.createWrite("assets", id, asset),
    ...commonWrites(actor, event, id, result)
  ];
  return commitIdempotent(req, body, writes, result);
}

async function updateAsset(req, actor, body) {
  requireRoles(actor, STAFF);
  if (!validId(body.id)) throw apiError("invalid_asset_id");
  const before = await store.getDocument("assets", body.id);
  if (!before) throw apiError("asset_not_found", 404);
  if (Number(body.revision) !== Number(before.revision || 1)) throw apiError("revision_conflict", 409);
  const allowed = ["namaBarang", "kategori", "kodeRuang", "kondisi", "nilaiPerolehan", "tahun", "merk", "nomorSeri", "sumberDana", "dokumenReferensi", "status"];
  const patch = {};
  allowed.forEach(key => { if (body.patch && Object.prototype.hasOwnProperty.call(body.patch, key)) patch[key] = body.patch[key]; });
  if (!Object.keys(patch).length) throw apiError("empty_asset_update");
  const textLimits = { namaBarang: 160, kategori: 100, merk: 120, nomorSeri: 120, sumberDana: 100, dokumenReferensi: 300 };
  Object.entries(textLimits).forEach(([key, limit]) => {
    if (Object.prototype.hasOwnProperty.call(patch, key)) patch[key] = cleanText(patch[key], limit);
  });
  if (Object.prototype.hasOwnProperty.call(patch, "namaBarang") && !patch.namaBarang) throw apiError("asset_required_fields");
  if (Object.prototype.hasOwnProperty.call(patch, "kategori") && !patch.kategori) throw apiError("asset_required_fields");
  if (Object.prototype.hasOwnProperty.call(patch, "kodeRuang")) {
    patch.kodeRuang = cleanText(patch.kodeRuang, 80);
    if (!patch.kodeRuang) throw apiError("asset_required_fields");
    await ensureRoomExists(patch.kodeRuang);
  }
  if (Object.prototype.hasOwnProperty.call(patch, "nilaiPerolehan")) {
    patch.nilaiPerolehan = Number(patch.nilaiPerolehan);
    if (!Number.isFinite(patch.nilaiPerolehan) || patch.nilaiPerolehan < 0) throw apiError("invalid_asset_value");
  }
  if (Object.prototype.hasOwnProperty.call(patch, "tahun")) {
    patch.tahun = Number(patch.tahun);
    if (!Number.isInteger(patch.tahun) || patch.tahun < 1900 || patch.tahun > new Date().getFullYear() + 1) throw apiError("invalid_asset_year");
  }
  if (patch.kondisi) {
    patch.kondisi = String(patch.kondisi).toUpperCase();
    if (!ASSET_CONDITIONS.has(patch.kondisi)) throw apiError("invalid_asset_condition");
  }
  if (patch.status) {
    patch.status = String(patch.status).toUpperCase();
    if (!ASSET_STATUSES.has(patch.status)) throw apiError("invalid_asset_status");
  }
  const after = { ...patch, revision: Number(before.revision || 1) + 1, updatedAt: new Date().toISOString(), updatedBy: actor.username };
  const event = eventRecord(actor, "ASSET_UPDATED", "asset", before.id, before, { ...before, ...after }, body.reason, before.id);
  const result = { success: true, id: before.id, revision: after.revision };
  const writes = [
    store.updateWrite("assets", before.id, after, before._updateTime),
    ...commonWrites(actor, event, before.id, result)
  ];
  return commitIdempotent(req, body, writes, result);
}

async function moveAsset(req, actor, body) {
  requireRoles(actor, STAFF);
  if (!validId(body.assetId)) throw apiError("invalid_asset_id");
  const before = await store.getDocument("assets", body.assetId);
  if (!before) throw apiError("asset_not_found", 404);
  if (Number(body.revision) !== Number(before.revision || 1)) throw apiError("revision_conflict", 409);
  if (["DIHENTIKAN", "DIGABUNG"].includes(String(before.status || "").toUpperCase())) throw apiError("asset_not_movable", 409);
  const quantity = Number(body.jumlah);
  const available = Math.max(1, Number(before.jumlah) || 1);
  const destination = cleanText(body.kodeRuangTujuan, 80);
  if (!destination || destination === before.kodeRuang) throw apiError("invalid_destination_room");
  await ensureRoomExists(destination);
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > available) throw apiError("invalid_movement_quantity");
  const now = new Date().toISOString();
  const movementId = crypto.randomUUID();
  let movedAssetId = before.id;
  const writes = [];
  let after;
  if (quantity === available) {
    after = { kodeRuang: destination, revision: Number(before.revision || 1) + 1, updatedAt: now, updatedBy: actor.username };
    writes.push(store.updateWrite("assets", before.id, after, before._updateTime));
  } else {
    if (before.trackingMode !== "group") throw apiError("partial_unit_movement_not_allowed");
    movedAssetId = crypto.randomUUID();
    const sourcePatch = { jumlah: available - quantity, revision: Number(before.revision || 1) + 1, updatedAt: now, updatedBy: actor.username };
    const moved = {
      ...before, id: movedAssetId, jumlah: quantity, kodeRuang: destination,
      parentAssetId: before.parentAssetId || before.id, createdAt: now, updatedAt: now,
      createdBy: actor.username, updatedBy: actor.username, revision: 1
    };
    delete moved._updateTime;
    writes.push(store.updateWrite("assets", before.id, sourcePatch, before._updateTime));
    writes.push(store.createWrite("assets", movedAssetId, moved));
    after = { ...sourcePatch, movedAssetId, movedQuantity: quantity };
  }
  const movement = {
    id: movementId, assetId: before.id, movedAssetId, jumlah: quantity,
    kodeRuangAsal: before.kodeRuang, kodeRuangTujuan: destination,
    actor: actor.username, actorRole: actor.role, reason: cleanText(body.reason, 500), createdAt: now
  };
  const event = eventRecord(actor, "ASSET_MOVED", "asset", before.id, before, { ...after, movementId, jumlah: quantity, kodeRuangAsal: before.kodeRuang, kodeRuangTujuan: destination }, body.reason, movementId);
  const result = { success: true, movementId, assetId: movedAssetId, jumlah: quantity };
  writes.push(store.createWrite("assetMovements", movementId, movement));
  writes.push(...commonWrites(actor, event, movementId, result));
  return commitIdempotent(req, body, writes, result);
}

async function createRoom(req, actor, body) {
  requireRoles(actor, STAFF);
  const input = body.room || body;
  const kodeRuang = cleanText(input.kodeRuang || input.kode, 80);
  const namaRuang = cleanText(input.namaRuang || input.nama, 160);
  const jenis = cleanText(input.jenis, 100);
  const kapasitas = Number(input.kapasitas || 0);
  if (!validId(kodeRuang) || !namaRuang || !jenis || !Number.isFinite(kapasitas) || kapasitas < 0) throw apiError("invalid_room");
  const existing = await store.getDocument("rooms", kodeRuang);
  if (existing) throw apiError("duplicate_room", 409);
  const now = new Date().toISOString();
  const room = {
    id: kodeRuang, kodeRuang, namaRuang, jenis,
    gedung: cleanText(input.gedung, 120),
    lantai: cleanText(input.lantai, 40),
    kapasitas,
    status: "AKTIF", createdAt: now, updatedAt: now,
    createdBy: actor.username, revision: 1
  };
  const event = eventRecord(actor, "ROOM_CREATED", "room", kodeRuang, null, room, body.reason, kodeRuang);
  const result = { success: true, id: kodeRuang, room };
  const writes = [store.createWrite("rooms", kodeRuang, room), ...commonWrites(actor, event, kodeRuang, result)];
  return commitIdempotent(req, body, writes, result);
}

async function createPurchase(req, actor, body) {
  requireRoles(actor, STAFF);
  const p = body.purchase || {};
  const nama = cleanText(p.nama || p.uraian, 180);
  const sumberDana = cleanText(p.sumberDana, 100);
  const nomorDokumen = cleanText(p.nomorDokumen, 120);
  const tanggal = cleanText(p.tanggal, 30);
  const nilai = Number(p.nilai || 0);
  const quantity = Number(p.jumlah || 0);
  const unitPrice = Number(p.hargaSatuan || 0);
  if (!nama || !sumberDana || !tanggal || !Number.isFinite(Date.parse(tanggal)) ||
      !Number.isFinite(nilai) || nilai < 0 || !Number.isSafeInteger(quantity) || quantity < 1 ||
      !Number.isFinite(unitPrice) || unitPrice < 0) throw apiError("invalid_purchase");
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const assetData = body.asset ? validateAsset(body.asset) : null;
  if (assetData) {
    await ensureRoomExists(assetData.kodeRuang);
    if (assetData.kodeBarang) {
      const current = await store.listCollection("assets");
      if (current.some(asset => String(asset.kodeBarang || "").toLowerCase() === assetData.kodeBarang.toLowerCase())) {
        throw apiError("duplicate_asset_code", 409);
      }
    }
  }
  const assetId = assetData ? crypto.randomUUID() : "";
  const purchase = {
    id, nama, sumberDana, nomorDokumen, tanggal, nilai,
    jumlah: quantity,
    hargaSatuan: unitPrice,
    rekening: cleanText(p.rekening, 120), lokasi: cleanText(p.lokasi, 120),
    dokumen: cleanText(p.dokumen, 500), penyedia: cleanText(p.penyedia, 160),
    assetIds: assetId ? [assetId] : [],
    createdAt: now, createdBy: actor.username, status: "TERCATAT"
  };
  const event = eventRecord(actor, "PURCHASE_RECORDED", "purchase", id, null, purchase, body.reason, id);
  const result = { success: true, id, assetIds: assetId ? [assetId] : [] };
  const writes = [store.createWrite("purchases", id, purchase), ...commonWrites(actor, event, id, result)];
  if (assetData) {
    const asset = {
      id: assetId, ...assetData, purchaseId: id, createdAt: now, updatedAt: now,
      createdBy: actor.username, updatedBy: actor.username
    };
    const assetEvent = eventRecord(actor, "ASSET_CREATED_FROM_PURCHASE", "asset", assetId, null, asset, body.reason, id);
    writes.push(store.createWrite("assets", assetId, asset), ...commonWrites(actor, assetEvent, id, result));
  }
  return commitIdempotent(req, body, writes, result);
}

async function createMaintenance(req, actor, body) {
  if (!actor || !(STAFF.has(actor.role) || ROOM_USERS.has(actor.role))) throw apiError("forbidden", 403);
  const input = body.report || body.maintenance || body;
  const kodeRuang = cleanText(input.kodeRuang, 80);
  const judul = cleanText(input.judul || input.namaBarang, 180);
  const deskripsi = cleanText(input.deskripsi || input.keterangan, 2000);
  const assetId = cleanText(input.assetId, 120);
  const priority = String(input.prioritas || "NORMAL").toUpperCase();
  const biaya = Math.max(0, Number(input.biaya) || 0);
  if (!kodeRuang || !judul || !deskripsi) throw apiError("invalid_report");
  if (ROOM_USERS.has(actor.role) && !actor.rooms.includes(kodeRuang)) throw apiError("room_forbidden", 403);
  await ensureRoomExists(kodeRuang);
  if (assetId) {
    const asset = await store.getDocument("assets", assetId);
    if (!asset || String(asset.kodeRuang || "") !== kodeRuang) throw apiError("asset_room_mismatch", 400);
  }
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const ticket = {
    id, kodeTiket: "SPR-" + now.slice(0, 10).replace(/-/g, "") + "-" + id.slice(0, 6).toUpperCase(),
    kodeRuang, assetId, judul, deskripsi, tindakan: cleanText(input.tindakan, 500), biaya, prioritas: ["DARURAT", "TINGGI", "NORMAL", "RENDAH"].includes(priority) ? priority : "NORMAL",
    status: "BARU", pelapor: actor.username, pelaporNama: actor.name, createdAt: now, updatedAt: now,
    revision: 1
  };
  const event = eventRecord(actor, "MAINTENANCE_REPORTED", "maintenance", id, null, ticket, "", id);
  const result = { success: true, id, kodeTiket: ticket.kodeTiket, status: ticket.status };
  const writes = [store.createWrite("maintenance", id, ticket), ...commonWrites(actor, event, id, result)];
  return commitIdempotent(req, body, writes, result);
}

async function updateMaintenance(req, actor, body) {
  requireRoles(actor, STAFF);
  if (!validId(body.id)) throw apiError("invalid_maintenance_id");
  const before = await store.getDocument("maintenance", body.id);
  if (!before) throw apiError("maintenance_not_found", 404);
  if (Number(body.revision) !== Number(before.revision || 1)) throw apiError("revision_conflict", 409);
  const status = String(body.status || "").toUpperCase();
  if (!MAINTENANCE_STATES.has(status)) throw apiError("invalid_maintenance_status");
  const now = new Date().toISOString();
  const after = { status, catatanPetugas: cleanText(body.catatan, 1000), updatedAt: now, updatedBy: actor.username, revision: Number(before.revision || 1) + 1 };
  const event = eventRecord(actor, "MAINTENANCE_STATUS_CHANGED", "maintenance", before.id, before, { ...before, ...after }, body.reason, before.id);
  const result = { success: true, id: before.id, status, revision: after.revision };
  const writes = [store.updateWrite("maintenance", before.id, after, before._updateTime), ...commonWrites(actor, event, before.id, result)];
  return commitIdempotent(req, body, writes, result);
}

async function publishSummary(actor) {
  requireRoles(actor, PUBLISH_ROLES);
  const summary = await getSummary(actor);
  const now = new Date().toISOString();
  const doc = {
    aset: summary.totals.aset,
    ruangan: summary.totals.ruangan,
    baik: summary.totals.baik,
    perluPerbaikan: summary.totals.perluPerbaikan,
    rusakBerat: summary.totals.rusakBerat,
    belumDinilai: summary.totals.belumDinilai,
    perluPenanganan: summary.totals.perluPenanganan,
    indeksKesehatan: summary.totals.indeksKesehatan,
    tiketTerbuka: summary.totals.tiketTerbuka,
    updatedAt: now,
    note: "Agregat publik terverifikasi; tanpa identitas pengguna, nilai perolehan, nomor seri, atau rincian transaksi."
  };
  const existing = await store.getDocument("publicSummary", "latest");
  const writes = [];
  if (existing) writes.push(store.updateWrite("publicSummary", "latest", doc, existing._updateTime));
  else writes.push(store.createWrite("publicSummary", "latest", { id: "latest", ...doc }));
  const event = eventRecord(actor, "PUBLIC_SUMMARY_PUBLISHED", "publicSummary", "latest", existing, doc, "Publikasi ringkasan agregat", "latest-" + now);
  writes.push(...commonWrites(actor, event, "latest-" + now, { success: true, updatedAt: now }));
  await store.commit(writes);
  return { success: true, summary: doc };
}

async function publicSummary() {
  return store.getDocument("publicSummary", "latest");
}

module.exports = async function sarprasData(req, res) {
  try {
    const op = String((req.query && req.query.op) || "");
    if (req.method === "GET" && op === "public-summary") {
      const summary = await publicSummary();
      return send(res, 200, { success: true, data: summary });
    }

    const actor = sessionFrom(req);
    if (!actor) return send(res, 401, { success: false, code: "session_invalid", message: "Sesi tidak valid atau kedaluwarsa." });

    if (req.method === "GET") {
      if (op === "assets") {
        if (!(READ_ALL.has(actor.role) || ROOM_USERS.has(actor.role))) throw apiError("forbidden", 403);
        return send(res, 200, { success: true, data: await getAssets(actor) });
      }
      if (op === "rooms") {
        if (!(READ_ALL.has(actor.role) || ROOM_USERS.has(actor.role))) throw apiError("forbidden", 403);
        return send(res, 200, { success: true, data: await getRooms(actor) });
      }
      if (op === "summary") {
        requireRoles(actor, READ_ALL);
        return send(res, 200, { success: true, ...(await getSummary(actor)) });
      }
      if (op === "reports") {
        if (!(READ_ALL.has(actor.role) || ROOM_USERS.has(actor.role))) throw apiError("forbidden", 403);
        return send(res, 200, { success: true, data: await listReports(actor) });
      }
      if (op === "history") {
        requireRoles(actor, STAFF);
        const [events, movements, audits, legacy] = await Promise.all([
          store.listCollection("assetEvents"), store.listCollection("assetMovements"),
          store.listCollection("auditLogs"), store.listCollection("legacyActivity")
        ]);
        return send(res, 200, { success: true, data: { events, movements, audits, legacy } });
      }
      return send(res, 404, { success: false, code: "unknown_operation" });
    }

    if (req.method !== "POST") return send(res, 405, { success: false, code: "method_not_allowed" });
    const body = req.body && typeof req.body === "object" ? req.body : {};
    let result;
    switch (body.action) {
      case "createAsset": result = await createAsset(req, actor, body); break;
      case "createRoom": result = await createRoom(req, actor, body); break;
      case "updateAsset": result = await updateAsset(req, actor, body); break;
      case "moveAsset": result = await moveAsset(req, actor, body); break;
      case "createPurchase": result = await createPurchase(req, actor, body); break;
      case "createMaintenance": result = await createMaintenance(req, actor, body); break;
      case "updateMaintenance": result = await updateMaintenance(req, actor, body); break;
      case "publishSummary": result = { replay: false, response: await publishSummary(actor) }; break;
      default: throw apiError("unknown_action", 404);
    }
    return send(res, 200, { ...result.response, replayed: result.replay });
  } catch (error) {
    const status = Number(error.status) || (["firestore_permission_denied", "sarpras_firestore_not_configured", "sarpras_firestore_token_failed", "firestore_request_failed", "firestore_collection_too_large"].includes(error.code) ? 503 : 400);
    const safeCode = String(error.code || "sarpras_data_error");
    const message = {
      session_invalid: "Sesi tidak valid atau kedaluwarsa.",
      forbidden: "Peran akun tidak memiliki izin untuk tindakan ini.",
      firestore_permission_denied: "Service Account belum memiliki izin Firestore pada project SARPRASIN.",
      sarpras_firestore_not_configured: "Konfigurasi Firebase project belum tersedia.",
      revision_conflict: "Data sudah berubah. Muat ulang data sebelum menyimpan kembali.",
      not_found: "Data tidak ditemukan.",
      room_not_found: "Ruang belum terdaftar. Tambahkan dahulu pada master lokasi.",
      duplicate_asset_code: "Kode aset sudah digunakan. Periksa data induk sebelum menyimpan.",
      invalid_room: "Kode, nama, dan jenis ruang wajib diisi. Kode hanya boleh menggunakan huruf, angka, tanda hubung, atau garis bawah.",
      duplicate_room: "Kode ruang sudah terdaftar.",
      invalid_asset_status: "Status aset tidak dikenali.",
      asset_room_mismatch: "Aset tidak ditemukan pada ruang yang dipilih.",
      asset_not_movable: "Aset berstatus dihentikan atau sudah digabung dan tidak dapat dimutasi."
    }[safeCode] || "Operasi data Sarpras tidak dapat diproses.";
    const body = { success: false, code: safeCode, message };
    if (safeCode === "firestore_permission_denied") {
      // Alasan dari Google (mis. SERVICE_DISABLED / IAM_PERMISSION_DENIED) agar pemeriksaan IAM tidak menebak.
      // Hanya token huruf besar/garis bawah; tanpa pesan bebas, project, atau kredensial.
      const reason = googleReason(error);
      if (reason) body.reason = reason;
      console.error("[sarpras-data] firestore_permission_denied reason=" + (reason || "unknown"));
    }
    return send(res, status, body);
  }
};

function googleReason(error) {
  const e = error && error.details && error.details.error;
  if (!e) return "";
  const safe = (v) => (/^[A-Z][A-Z0-9_]{2,60}$/.test(String(v || "")) ? String(v) : "");
  const info = Array.isArray(e.details) ? e.details.find((d) => d && d.reason) : null;
  return safe(info && info.reason) || safe(e.status);
}

module.exports.googleReason = googleReason;
