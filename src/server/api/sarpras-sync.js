"use strict";

/* Manual/cron-safe dispatcher for Firestore -> Google Sheets outbox sync. */
const crypto = require("crypto");
const store = require("../lib/sarpras-firestore");
const sheets = require("../lib/sarpras-sheets-sync");

const SYNC_ROLES = new Set(["admin_sarpras", "staff_sarpras", "arsiparis"]);

function send(res, status, payload) {
  res.setHeader("Cache-Control", "no-store, max-age=0");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("X-Content-Type-Options", "nosniff");
  return res.status(status).json(payload);
}

function actorFrom(req) {
  const secret = String(process.env.SARPRAS_SESSION_SECRET || "");
  const header = req.headers && req.headers.authorization;
  const match = typeof header === "string" ? header.match(/^Bearer\s+([^\s]+)$/i) : null;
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

module.exports = async function sarprasSync(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return send(res, 405, { success: false, code: "method_not_allowed" });
  }
  const actor = actorFrom(req);
  if (!actor) return send(res, 401, { success: false, code: "session_invalid" });
  if (!SYNC_ROLES.has(actor.role)) return send(res, 403, { success: false, code: "forbidden" });

  const runId = crypto.randomUUID();
  const startedAt = new Date().toISOString();
  try {
    const pending = (await store.listCollection("syncOutbox"))
      .filter(item => item.status === "PENDING")
      .sort((a, b) => String(a.createdAt || "").localeCompare(String(b.createdAt || "")))
      .slice(0, 100);

    if (!pending.length) {
      return send(res, 200, { success: true, runId, processed: 0, appended: 0, message: "Tidak ada transaksi yang menunggu sinkronisasi." });
    }

    const definitions = {
      Firestore_Events: ["Snapshot_Event_ID", "Event_ID", "Created_At", "Actor", "Actor_Role", "Action", "Entity_Type", "Entity_ID", "Reason", "Payload_JSON", "Outbox_ID"],
      Firestore_Assets: ["Snapshot_Event_ID", "Event_ID", "Asset_ID", "Kode_Barang", "Nama_Barang", "Kategori", "Tracking_Mode", "Jumlah", "Kondisi", "Status", "Kode_Ruang", "Tahun", "Nilai_Perolehan", "Sumber_Dana", "Purchase_ID", "Snapshot_JSON"],
      Firestore_Rooms: ["Snapshot_Event_ID", "Event_ID", "Room_ID", "Kode_Ruang", "Nama_Ruangan", "Jenis", "Gedung", "Lantai", "Kapasitas", "Snapshot_JSON"],
      Firestore_Purchases: ["Snapshot_Event_ID", "Event_ID", "Purchase_ID", "Tanggal", "Nama", "Sumber_Dana", "Nilai", "Jumlah", "Penyedia", "Status", "Snapshot_JSON"],
      Firestore_Maintenance: ["Snapshot_Event_ID", "Event_ID", "Ticket_ID", "Kode_Tiket", "Kode_Ruang", "Asset_ID", "Judul", "Prioritas", "Status", "Estimasi_Biaya", "Snapshot_JSON"],
      Firestore_Movements: ["Snapshot_Event_ID", "Event_ID", "Movement_ID", "Asset_ID", "Moved_Asset_ID", "Jumlah", "Kode_Ruang_Asal", "Kode_Ruang_Tujuan", "Reason", "Created_At"]
    };
    const tabs = Object.keys(definitions);
    await Promise.all(tabs.map(tab => sheets.ensureSheet(tab, definitions[tab])));
    const known = Object.fromEntries(await Promise.all(tabs.map(async tab => [tab, await sheets.existingEventIds(tab)])));
    const rows = Object.fromEntries(tabs.map(tab => [tab, []]));
    const syncedIds = [];

    const appendSnapshot = (tab, eventId, snapshot, outboxId) => {
      if (!snapshot) return;
      const data = { ...snapshot };
      delete data._updateTime;
      const id = String(eventId) + ":" + String(data.id || "");
      if (known[tab].has(id)) return;
      known[tab].add(id);
      const json = JSON.stringify(data);
      if (tab === "Firestore_Assets") rows[tab].push([
        id, eventId, data.id || "", data.kodeBarang || "", data.namaBarang || "",
        data.kategori || "", data.trackingMode || "", Number(data.jumlah) || 1,
        data.kondisi || "", data.status || "", data.kodeRuang || "", data.tahun || "",
        Number(data.nilaiPerolehan || data.nilai || 0), data.sumberDana || "", data.purchaseId || "", json
      ]);
      if (tab === "Firestore_Rooms") rows[tab].push([
        id, eventId, data.id || "", data.kodeRuang || "", data.namaRuang || "",
        data.jenis || "", data.gedung || "", data.lantai || "", Number(data.kapasitas) || 0, json
      ]);
      if (tab === "Firestore_Purchases") rows[tab].push([
        id, eventId, data.id || "", data.tanggal || "", data.nama || "",
        data.sumberDana || "", Number(data.nilai) || 0, Number(data.jumlah) || 0,
        data.penyedia || "", data.status || "", json
      ]);
      if (tab === "Firestore_Maintenance") rows[tab].push([
        id, eventId, data.id || "", data.kodeTiket || "", data.kodeRuang || "",
        data.assetId || "", data.judul || "", data.prioritas || "", data.status || "",
        Number(data.biaya) || 0, json
      ]);
    };

    for (const item of pending) {
      if (!item.eventId) continue;
      const eventId = String(item.eventId);
      if (!known.Firestore_Events.has(eventId)) {
        rows.Firestore_Events.push([
          eventId, eventId, String(item.createdAt || ""), String(item.actor || ""),
          String(item.actorRole || ""), String(item.action || ""), String(item.entityType || ""),
          String(item.entityId || ""), String(item.reason || ""), JSON.stringify(item.payload || {}), String(item.id)
        ]);
        known.Firestore_Events.add(eventId);
      }

      const payload = item.payload || {};
      if (item.action === "ASSET_MOVED") {
        const movementKey = eventId + ":" + String(payload.movementId || eventId);
        if (!known.Firestore_Movements.has(movementKey)) {
          rows.Firestore_Movements.push([
            movementKey, eventId, payload.movementId || eventId, item.entityId || "",
            payload.movedAssetId || "", Number(payload.jumlah) || 0,
            payload.kodeRuangAsal || "", payload.kodeRuangTujuan || "",
            String(item.reason || ""), String(item.createdAt || "")
          ]);
          known.Firestore_Movements.add(movementKey);
        }
      }
      if (item.entityType === "asset") {
        const ids = [String(item.entityId || "")];
        if (payload.movedAssetId) ids.push(String(payload.movedAssetId));
        for (const id of [...new Set(ids)].filter(Boolean)) {
          let snapshot = payload.id === id ? payload : null;
          if (!snapshot || item.action === "ASSET_MOVED") snapshot = await store.getDocument("assets", id);
          appendSnapshot("Firestore_Assets", eventId, snapshot, item.id);
        }
      } else if (item.entityType === "room") {
        const snapshot = payload.id ? payload : await store.getDocument("rooms", String(item.entityId));
        appendSnapshot("Firestore_Rooms", eventId, snapshot, item.id);
      } else if (item.entityType === "purchase") {
        const snapshot = payload.id ? payload : await store.getDocument("purchases", String(item.entityId));
        appendSnapshot("Firestore_Purchases", eventId, snapshot, item.id);
      } else if (item.entityType === "maintenance") {
        const snapshot = payload.id ? payload : await store.getDocument("maintenance", String(item.entityId));
        appendSnapshot("Firestore_Maintenance", eventId, snapshot, item.id);
      }
      syncedIds.push(item.id);
    }

    await Promise.all(tabs.map(tab => sheets.appendRows(tab, rows[tab])));
    const appendedByTab = Object.fromEntries(tabs.map(tab => [tab, rows[tab].length]));
    const appended = Object.values(appendedByTab).reduce((sum, count) => sum + count, 0);

    const now = new Date().toISOString();
    const updates = pending.filter(item => syncedIds.includes(item.id) && item._updateTime).map(item =>
      store.updateWrite("syncOutbox", item.id, {
        status: "SYNCED",
        attempts: Number(item.attempts || 0) + 1,
        syncedAt: now,
        lastError: ""
      }, item._updateTime)
    );
    for (let i = 0; i < updates.length; i += 350) await store.commit(updates.slice(i, i + 350));

    const run = {
      id: runId, status: "SUCCESS", startedAt, completedAt: now,
      requestedBy: actor.username, requestedByRole: actor.role,
      scanned: pending.length, processed: syncedIds.length, appended, appendedByTab
    };
    await store.commit([
      store.createWrite("syncRuns", runId, run),
      store.createWrite("auditLogs", crypto.randomUUID(), {
        action: "GOOGLE_SHEETS_SYNC_COMPLETED",
        entityType: "syncRun",
        entityId: runId,
        actor: actor.username,
        actorRole: actor.role,
        createdAt: now,
        details: { processed: syncedIds.length, appended: append.length }
      })
    ]);

    return send(res, 200, { success: true, runId, processed: syncedIds.length, appended, appendedByTab, syncedAt: now });
  } catch (error) {
    const status = Number(error.status) || 503;
    const code = String(error.code || "sarpras_sync_failed");
    const message = code === "sarpras_sheets_sync_not_configured"
      ? "Kredensial Google Sheets untuk sinkronisasi belum tersedia."
      : code === "firestore_permission_denied"
        ? "Service Account belum memiliki izin Firestore."
        : "Sinkronisasi tertunda. Data tetap tersimpan di Firestore dan akan dicoba kembali.";
    const reason = /^[A-Z][A-Z0-9_]{2,60}$/.test(String(error.reason || "")) ? String(error.reason) : "";
    console.error("[sarpras-sync] " + code + " http=" + (error.status || "") + " reason=" + (reason || "unknown"));
    const body = { success: false, code, runId, message };
    if (reason) body.reason = reason;
    return send(res, status, body);
  }
};
