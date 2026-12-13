/**
 * Digital Skills Programme — trainer/admin logbook API.
 * Uses the existing signed Kesiswaan session and server-only Supabase secret.
 * POST accepts JSON; optional attachment is base64 (max 3 MiB).
 */
const crypto = require("crypto");
const { verifyAdmin } = require("../../kesiswaan/api/admin-auth");

const BUCKET = "digital-kelas-logbook";
const TABLE = "digital_skill_logbooks";
const MAX_FILE_BYTES = 3 * 1024 * 1024;
const MIME_EXT = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx"
};

function jsonBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") {
    try { return JSON.parse(req.body); } catch (_) { return {}; }
  }
  return {};
}

function normClass(value) {
  return String(value || "").trim().toUpperCase().replace(/\s+/g, "-");
}

function session(req) {
  const auth = verifyAdmin(req, ["komisi", "digital-kelas"]);
  if (!auth.configured) return { error: [503, "Autentikasi belum dikonfigurasi."] };
  if (!auth.ok) return { error: [401, "Sesi tidak valid. Silakan login ulang."] };
  const isAdmin = auth.roles.includes("komisi");
  const classes = [...new Set((auth.kelas || []).map(normClass).filter(Boolean))];
  if (!isAdmin && (!auth.roles.includes("digital-kelas") || !classes.length)) {
    return { error: [403, "Akun Trainer belum memiliki penugasan kelas."] };
  }
  return { auth, isAdmin, classes };
}

function supabaseConfig() {
  const url = String(process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/$/, "");
  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  return url && key ? { url, key } : null;
}

async function sbFetch(config, path, options = {}) {
  return fetch(config.url + path, {
    ...options,
    headers: {
      // Supabase API keys (including sb_secret_*) belong in apikey only.
      // They are not user JWTs and must not be sent as Authorization: Bearer.
      apikey: config.key,
      ...(options.headers || {})
    }
  });
}

async function verifyPrivateBucket(config) {
  const response = await sbFetch(config, "/storage/v1/bucket/" + BUCKET);
  if (!response.ok) throw new Error("Tidak dapat memverifikasi konfigurasi bucket logbook.");
  const bucket = await response.json();
  if (bucket.public !== false) throw new Error("Bucket logbook harus bersifat private. Ubah bucket digital-kelas-logbook menjadi private sebelum mengunggah lampiran.");
}

async function ensureBucket(config) {
  const existing = await sbFetch(config, "/storage/v1/bucket/" + BUCKET);
  if (existing.ok) return verifyPrivateBucket(config);
  if (existing.status !== 404) throw new Error("Tidak dapat memverifikasi konfigurasi private bucket logbook.");

  const response = await sbFetch(config, "/storage/v1/bucket", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      id: BUCKET,
      name: BUCKET,
      public: false,
      file_size_limit: MAX_FILE_BYTES,
      allowed_mime_types: Object.keys(MIME_EXT)
    })
  });
  if (response.ok) return;
  if (response.status === 409) return verifyPrivateBucket(config);
  const detail = await response.text();
  throw new Error("Storage bucket belum siap: " + detail.slice(0, 240));
}

function cleanText(value, max) {
  return String(value || "").trim().slice(0, max);
}

function validatePayload(body, scope) {
  const date = cleanText(body.meeting_date, 10);
  const className = normClass(body.class_name);
  const parsedDate = new Date(date + "T00:00:00Z");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date) {
    return { error: "Tanggal kegiatan tidak valid." };
  }
  if (!className) return { error: "Kelas wajib dipilih." };
  if (!scope.isAdmin && !scope.classes.includes(className)) return { forbidden: true };
  const meetingNo = Number(body.meeting_no);
  if (!Number.isInteger(meetingNo) || meetingNo < 1 || meetingNo > 500) {
    return { error: "Pertemuan ke- harus berupa angka 1–500." };
  }
  const topic = cleanText(body.topic, 180);
  if (!topic) return { error: "Materi atau topik wajib diisi." };
  const attendance = body.attendance_count === undefined || body.attendance_count === null || body.attendance_count === "" ? 0 : Number(body.attendance_count);
  if (!Number.isInteger(attendance) || attendance < 0 || attendance > 100) return { error: "Jumlah peserta hadir harus berupa angka 0–100." };
  return {
    row: {
      meeting_date: date,
      class_name: className,
      meeting_no: meetingNo,
      topic,
      learning_objectives: cleanText(body.learning_objectives, 3000),
      activities: cleanText(body.activities, 6000),
      attendance_count: attendance,
      outcomes: cleanText(body.outcomes, 4000),
      obstacles: cleanText(body.obstacles, 3000),
      follow_up: cleanText(body.follow_up, 3000),
      trainer_username: scope.auth.username,
      trainer_name: scope.auth.nama || scope.auth.username
    }
  };
}

async function uploadAttachment(config, body, className) {
  if (!body.attachment) return null;
  const attachment = body.attachment;
  const mime = String(attachment.mime_type || "").toLowerCase();
  const ext = MIME_EXT[mime];
  if (!ext) throw new Error("Jenis lampiran tidak didukung. Gunakan PDF, JPG, PNG, WebP, DOCX, atau PPTX.");
  const base64 = String(attachment.base64 || "").replace(/^data:[^,]+;base64,/, "");
  if (!base64 || base64.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(base64)) throw new Error("Data lampiran tidak valid.");
  const buffer = Buffer.from(base64, "base64");
  if (!buffer.length || buffer.length > MAX_FILE_BYTES) throw new Error("Ukuran lampiran maksimal 3 MB.");
  const signature = buffer.subarray(0, 12);
  const validSignature = mime === "application/pdf" ? signature.subarray(0, 5).toString() === "%PDF-" :
    mime === "image/jpeg" ? signature[0] === 0xff && signature[1] === 0xd8 && signature[2] === 0xff :
    mime === "image/png" ? signature.subarray(0, 8).equals(Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a])) :
    mime === "image/webp" ? signature.subarray(0, 4).toString() === "RIFF" && signature.subarray(8, 12).toString() === "WEBP" :
    signature[0] === 0x50 && signature[1] === 0x4b && signature[2] === 0x03 && signature[3] === 0x04;
  if (!validSignature) throw new Error("Isi file tidak sesuai dengan tipe lampiran yang dipilih.");
  const path = className.toLowerCase().replace(/[^a-z0-9-]/g, "-") + "/" + crypto.randomUUID() + "." + ext;
  await ensureBucket(config);
  const response = await sbFetch(config, "/storage/v1/object/" + BUCKET + "/" + path.split("/").map(encodeURIComponent).join("/"), {
    method: "POST",
    headers: { "Content-Type": mime, "x-upsert": "false" },
    body: buffer
  });
  if (!response.ok) throw new Error("Gagal menyimpan lampiran: " + (await response.text()).slice(0, 220));
  return {
    attachment_path: path,
    attachment_name: cleanText(attachment.file_name, 180) || ("lampiran." + ext),
    attachment_mime: mime,
    attachment_size: buffer.length
  };
}

async function listLogs(req, res, config, scope) {
  const queryInput = req.query || {};
  const classFilter = normClass(queryInput.kelas || "");
  const from = cleanText(queryInput.dari, 10);
  const to = cleanText(queryInput.sampai, 10);
  if (classFilter && !scope.isAdmin && !scope.classes.includes(classFilter)) {
    return res.status(403).json({ success: false, message: "Trainer tidak memiliki akses ke kelas yang diminta." });
  }
  const validDate = (value) => !value || (/^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value + "T00:00:00Z")) && new Date(value + "T00:00:00Z").toISOString().slice(0, 10) === value);
  if (!validDate(from) || !validDate(to) || (from && to && from > to)) {
    return res.status(400).json({ success: false, message: "Rentang tanggal logbook tidak valid." });
  }
  const query = new URLSearchParams({
    select: "id,meeting_date,class_name,meeting_no,topic,learning_objectives,activities,attendance_count,outcomes,obstacles,follow_up,trainer_username,trainer_name,attachment_path,attachment_name,attachment_mime,attachment_size,created_at",
    order: "meeting_date.desc,created_at.desc",
    limit: "1000"
  });
  // Terapkan pembatas kelas dan rentang tanggal langsung di PostgREST.
  // Ini mencegah logbook kelas lain memenuhi batas hasil sebelum data Trainer difilter.
  if (!scope.isAdmin) {
    const classValues = scope.classes.map((value) => '"' + value.replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"');
    query.set("class_name", "in.(" + classValues.join(",") + ")");
  }
  if (classFilter) query.set("class_name", "eq." + classFilter);
  if (from && to) query.set("and", "(meeting_date.gte." + from + ",meeting_date.lte." + to + ")");
  else if (from) query.set("meeting_date", "gte." + from);
  else if (to) query.set("meeting_date", "lte." + to);
  const response = await sbFetch(config, "/rest/v1/" + TABLE + "?" + query.toString());
  if (response.status === 404 || response.status === 400) {
    return res.status(503).json({ success: false, configured: false, code: "LOGBOOK_SCHEMA_MISSING", message: "Tabel logbook belum tersedia. Terapkan SQL setup Digital Kelas terlebih dahulu." });
  }
  if (!response.ok) throw new Error("Gagal membaca logbook: " + (await response.text()).slice(0, 220));
  let rows = await response.json();
  if (!scope.isAdmin) rows = rows.filter((row) => scope.classes.includes(normClass(row.class_name)));
  if (classFilter) rows = rows.filter((row) => normClass(row.class_name) === classFilter);
  if (from) rows = rows.filter((row) => row.meeting_date >= from);
  if (to) rows = rows.filter((row) => row.meeting_date <= to);
  if (rows.some((row) => row.attachment_path)) await ensureBucket(config);
  rows = await Promise.all(rows.map(async (row) => {
    if (!row.attachment_path) return row;
    const signed = await sbFetch(config, "/storage/v1/object/sign/" + BUCKET + "/" + row.attachment_path.split("/").map(encodeURIComponent).join("/"), {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ expiresIn: 3600 })
    });
    if (!signed.ok) return row;
    const payload = await signed.json();
    const signedPath = payload.signedURL || payload.signedUrl || "";
    return { ...row, attachment_url: signedPath.startsWith("http") ? signedPath : signedPath ? config.url + "/storage/v1" + signedPath : null };
  }));
  return res.status(200).json({
    success: true,
    role: scope.isAdmin ? "admin" : "trainer",
    allowedClasses: scope.isAdmin ? [] : scope.classes,
    filters: { kelas: classFilter, dari: from, sampai: to },
    data: rows
  });
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const scope = session(req);
  if (scope.error) return res.status(scope.error[0]).json({ success: false, message: scope.error[1] });
  const config = supabaseConfig();
  if (!config) return res.status(503).json({
    success: false,
    configured: false,
    code: "SUPABASE_SERVER_CONFIG_MISSING",
    message: "Penyimpanan logbook belum dikonfigurasi. Admin perlu menambahkan SUPABASE_URL dan SUPABASE_SECRET_KEY di environment server."
  });

  if (req.method === "GET") {
    try { return await listLogs(req, res, config, scope); }
    catch (error) { return res.status(502).json({ success: false, message: error.message || "Gagal membaca logbook." }); }
  }

  if (req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ success: false, message: "Metode tidak diizinkan." });
  }

  const body = jsonBody(req);
  const validated = validatePayload(body, scope);
  if (validated.forbidden) return res.status(403).json({ success: false, message: "Trainer tidak memiliki akses ke kelas tersebut." });
  if (validated.error) return res.status(400).json({ success: false, message: validated.error });

  let attachment = null;
  try {
    attachment = await uploadAttachment(config, body, validated.row.class_name);
    const row = { ...validated.row, ...(attachment || {}) };
    const response = await sbFetch(config, "/rest/v1/" + TABLE, {
      method: "POST",
      headers: { "Content-Type": "application/json", Prefer: "return=representation" },
      body: JSON.stringify(row)
    });
    if (response.status === 404 || response.status === 400) {
      if (attachment) {
        await sbFetch(config, "/storage/v1/object/" + BUCKET + "/" + attachment.attachment_path.split("/").map(encodeURIComponent).join("/"), { method: "DELETE" }).catch(() => {});
      }
      return res.status(503).json({ success: false, configured: false, code: "LOGBOOK_SCHEMA_MISSING", message: "Tabel logbook belum tersedia. Terapkan SQL setup Digital Kelas terlebih dahulu." });
    }
    if (!response.ok) throw new Error("Gagal menyimpan logbook: " + (await response.text()).slice(0, 240));
    const inserted = await response.json();
    return res.status(201).json({ success: true, message: "Logbook berhasil disimpan.", data: inserted[0] || null });
  } catch (error) {
    if (attachment) {
      await sbFetch(config, "/storage/v1/object/" + BUCKET + "/" + attachment.attachment_path.split("/").map(encodeURIComponent).join("/"), { method: "DELETE" }).catch(() => {});
    }
    return res.status(400).json({ success: false, message: error.message || "Logbook gagal disimpan." });
  }
};

module.exports._validatePayload = validatePayload;
module.exports._normClass = normClass;
