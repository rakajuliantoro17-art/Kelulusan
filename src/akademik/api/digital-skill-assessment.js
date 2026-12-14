/**
 * Asesmen Awal Digital Skill — submit siswa + hasil untuk admin/trainer.
 *
 * POST (publik, tanpa login siswa):
 *   Identitas ditetapkan SERVER dari Data_Siswa (Kesiswaan): NIS atau NISN
 *   harus cocok DAN nama lengkap harus cocok. Nama, kelas, dan NIS yang
 *   disimpan berasal dari data sekolah, bukan dari browser. Satu respons per
 *   siswa per tahun ajaran (unique constraint) dan tidak dapat diubah.
 * GET (admin / trainer digital-kelas): admin melihat semua, trainer hanya
 *   kelas penugasannya. Penyimpanan: Supabase (tabel digital_skill_assessments).
 */
const { verifyAdmin } = require("../../kesiswaan/api/admin-auth");

const TABLE = "digital_skill_assessments";
const CONSENT_VERSION = "2026-12-v1";
const MAX_BODY_BYTES = 24 * 1024;

const DOMAINS = {
  information: [1], safety: [2, 3], productivity: [4], design: [5],
  video: [6, 7], ai: [8], coding: [9, 10], collaboration: [11, 12]
};

const ENUMS = {
  participant: ["Ya", "Belum yakin"],
  device: ["Smartphone", "Laptop", "Komputer desktop", "Tablet", "Meminjam perangkat orang lain", "Belum memiliki akses perangkat pribadi"],
  internetFreq: ["Setiap hari", "Beberapa kali seminggu", "Sekali seminggu", "Jarang", "Hampir tidak pernah"],
  offlineEase: ["Sangat mudah", "Cukup mudah", "Agak sulit", "Sangat sulit", "Belum tahu"],
  firstPriority: ["AI", "Desain grafis/konten digital", "Video/fotografi", "Digital marketing", "Coding/website/aplikasi", "IoT", "Game edukatif", "Literasi dan keamanan digital", "Masih ingin mencoba beberapa bidang"],
  confidence: ["Sangat percaya diri", "Cukup percaya diri", "Netral", "Kurang percaya diri", "Belum percaya diri"],
  learnStyle: ["Praktik langsung dengan panduan langkah demi langkah", "Video tutorial dan demonstrasi", "Diskusi dan kerja kelompok", "Mengerjakan proyek/karya nyata", "Membaca panduan tertulis", "Kombinasi beberapa cara"]
};
const MULTI = {
  activities: { max: 10, exclusive: "Belum pernah melakukan aktivitas di atas", options: ["Mencari informasi untuk tugas/sekolah", "Membuat dokumen atau presentasi", "Mengedit foto atau desain", "Mengedit video atau audio", "Mengelola media sosial", "Berjualan atau mempromosikan produk secara online", "Menggunakan AI seperti chatbot atau pembuat gambar", "Membuat website/aplikasi atau mencoba coding", "Menggunakan perangkat elektronik/sensor/IoT", "Belum pernah melakukan aktivitas di atas"] },
  interests: { max: 3, exclusive: "Belum memiliki pilihan", options: ["Literasi digital dan keamanan digital", "Kecerdasan buatan (AI)", "Desain grafis dan poster digital", "Fotografi, video, dan konten digital", "Digital marketing, media sosial, dan e-commerce", "Coding dan pembuatan website/aplikasi", "Internet of Things (IoT) dan teknologi perangkat", "Game dan pengembangan permainan edukatif", "Pemanfaatan teknologi untuk masalah sosial/lingkungan", "Belum memiliki pilihan"] },
  barriers: { max: 8, exclusive: "Tidak ada kendala yang saya ketahui saat ini", options: ["Keterbatasan perangkat", "Koneksi internet", "Belum memahami istilah/konsep digital", "Kurang percaya diri untuk mencoba", "Kesulitan membagi waktu", "Belum menemukan bidang yang diminati", "Tidak ada kendala yang saya ketahui saat ini", "Lainnya"] }
};
// Kunci jawaban soal pemahaman (tidak dinilai rapor; hanya pemetaan kebutuhan).
const KNOWLEDGE = [
  { key: "know_01", correct: "Tidak memberikan kode, memeriksa melalui kanal resmi, dan melaporkan pesan mencurigakan", options: ["Memberikan kode agar akun tidak diblokir", "Meneruskan pesan ke teman", "Tidak memberikan kode, memeriksa melalui kanal resmi, dan melaporkan pesan mencurigakan", "Membalas pesan dengan data pribadi"] },
  { key: "know_02", correct: "Memeriksa sumber, tanggal, bukti, dan membandingkan dengan sumber tepercaya", options: ["Langsung membagikannya", "Memeriksa sumber, tanggal, bukti, dan membandingkan dengan sumber tepercaya", "Memercayainya jika banyak yang menyukai", "Mengubah judul agar lebih menarik lalu membagikan"] },
  { key: "know_03", correct: "Memeriksa akurasi, memperbaiki sesuai kebutuhan, dan menyampaikan penggunaan AI bila relevan", options: ["Menganggap semua hasil AI pasti benar", "Memeriksa akurasi, memperbaiki sesuai kebutuhan, dan menyampaikan penggunaan AI bila relevan", "Memasukkan data pribadi teman agar hasil lebih lengkap", "Menggunakan hasil tanpa membaca ulang"] },
  { key: "know_04", correct: "Mengolah data dalam tabel, melakukan perhitungan, dan membuat ringkasan", options: ["Mengolah data dalam tabel, melakukan perhitungan, dan membuat ringkasan", "Mengedit video", "Menggambar ilustrasi vektor", "Mengirim pesan instan"] }
];

function jsonBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") { try { return JSON.parse(req.body); } catch (_) { return null; } }
  return {};
}
const normClass = (v) => String(v || "").trim().toUpperCase().replace(/\s+/g, "-");
const normName = (v) => String(v || "").normalize("NFKC").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
const digits = (v) => String(v || "").replace(/\D+/g, "");
const clean = (v, max) => String(v == null ? "" : v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").trim().slice(0, max);

function academicYear(date) {
  const d = date || new Date();
  const y = d.getUTCFullYear();
  return d.getUTCMonth() + 1 >= 7 ? y + "/" + (y + 1) : (y - 1) + "/" + y;
}

function supabaseConfig() {
  const url = String(process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/$/, "");
  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  return url && key ? { url, key } : null;
}
function sbFetch(config, path, options = {}) {
  // Kunci sb_secret_* hanya di header apikey, bukan Authorization.
  return fetch(config.url + path, { ...options, headers: { apikey: config.key, ...(options.headers || {}) } });
}

/** Validasi + turunkan skor. Mengembalikan { answers, domainScores, knowledgeCorrect } atau { error }. */
function validateAnswers(body) {
  const a = {};
  for (const [k, opts] of Object.entries(ENUMS)) {
    const v = String(body[k] == null ? "" : body[k]);
    if (!opts.includes(v)) return { error: "Jawaban untuk \"" + k + "\" tidak valid." };
    a[k] = v;
  }
  for (const [k, def] of Object.entries(MULTI)) {
    const raw = Array.isArray(body[k]) ? body[k] : [];
    const vals = [...new Set(raw.map(String))];
    if (!vals.length) return { error: "Pilih minimal satu jawaban untuk \"" + k + "\"." };
    if (vals.some((x) => !def.options.includes(x))) return { error: "Pilihan \"" + k + "\" tidak valid." };
    if (vals.includes(def.exclusive) && vals.length > 1) return { error: "Pilihan \"" + k + "\" saling bertentangan." };
    if (k === "interests" && vals.length > 3) return { error: "Minat maksimal 3 pilihan." };
    a[k] = vals;
  }
  const scale = {};
  for (let i = 1; i <= 12; i++) {
    const key = "scale_" + String(i).padStart(2, "0");
    const n = Number(body[key]);
    if (!Number.isInteger(n) || n < 1 || n > 5) return { error: "Butir kemampuan diri " + i + " belum diisi dengan benar." };
    scale[key] = n;
  }
  a.scale = scale;
  let correct = 0;
  a.knowledge = {};
  for (const q of KNOWLEDGE) {
    const v = String(body[q.key] == null ? "" : body[q.key]);
    if (!q.options.includes(v)) return { error: "Soal pemahaman belum dijawab dengan benar." };
    a.knowledge[q.key] = v;
    if (v === q.correct) correct++;
  }
  a.workIdea = clean(body.workIdea, 1500);
  a.hope = clean(body.hope, 1000);
  a.specialNeeds = clean(body.specialNeeds, 1000);
  if (body.consent !== true && body.consent !== "true" && body.consent !== "on") return { error: "Pernyataan persetujuan wajib dicentang." };
  const domainScores = {};
  for (const [d, idx] of Object.entries(DOMAINS)) {
    const sum = idx.reduce((s, i) => s + scale["scale_" + String(i).padStart(2, "0")], 0);
    domainScores[d] = Math.round((sum / idx.length) * 100) / 100;
  }
  return { answers: a, domainScores, knowledgeCorrect: correct };
}

/** Cocokkan identitas dengan data sekolah. Kembalikan siswa atau { error }. */
function matchStudent(list, numberInput, nameInput) {
  const num = digits(numberInput);
  const name = normName(nameInput);
  if (num.length < 4 || !name) return { error: "NIS/NISN dan nama lengkap wajib diisi." };
  let method = "";
  let found = list.find((s) => digits(s.nisn) && digits(s.nisn) === num);
  if (found) method = "nisn+nama";
  else { found = list.find((s) => digits(s.nis) === num); if (found) method = "nis+nama"; }
  // Pesan sengaja sama untuk NIS salah maupun nama salah agar tidak membocorkan data.
  if (!found || normName(found.nama) !== name) return { error: "Data tidak cocok dengan data siswa sekolah. Periksa NIS/NISN dan nama sesuai data sekolah." };
  return { student: found, method };
}

const hits = new Map(); // pembatas laju best-effort per instance
function limited(req) {
  const ip = String((req.headers && (req.headers["x-forwarded-for"] || req.headers["x-real-ip"])) || "?").split(",")[0].trim();
  const now = Date.now();
  const arr = (hits.get(ip) || []).filter((t) => now - t < 10 * 60 * 1000);
  arr.push(now); hits.set(ip, arr);
  if (hits.size > 2000) hits.clear();
  return arr.length > 12;
}

function session(req) {
  const auth = verifyAdmin(req, ["komisi", "digital-kelas"]);
  if (!auth.configured) return { error: [503, "Autentikasi belum dikonfigurasi."] };
  if (!auth.ok) return { error: [401, "Sesi tidak valid. Silakan login ulang."] };
  const isAdmin = auth.roles.includes("komisi");
  const classes = [...new Set((auth.kelas || []).map(normClass).filter(Boolean))];
  if (!isAdmin && (!auth.roles.includes("digital-kelas") || !classes.length)) return { error: [403, "Akun Trainer belum memiliki penugasan kelas."] };
  return { auth, isAdmin, classes };
}

async function submit(req, res, config) {
  if (limited(req)) return res.status(429).json({ success: false, message: "Terlalu banyak percobaan. Coba lagi beberapa menit lagi." });
  const raw = typeof req.body === "string" ? req.body : JSON.stringify(req.body || {});
  if (Buffer.byteLength(raw) > MAX_BODY_BYTES) return res.status(413).json({ success: false, message: "Data terlalu besar." });
  const body = jsonBody(req);
  if (!body || typeof body !== "object") return res.status(400).json({ success: false, message: "Format data tidak valid." });
  const v = validateAnswers(body);
  if (v.error) return res.status(400).json({ success: false, message: v.error });

  const { ambilSiswa } = require("./_lib/siswa-sync");
  const { list } = await ambilSiswa(process.env.GOOGLE_SHEET_ID_ABSENSI);
  const m = matchStudent(list, body.studentNumber, body.fullName);
  if (m.error) return res.status(403).json({ success: false, message: m.error });
  const s = m.student;
  const row = {
    academic_year: academicYear(),
    nis: String(s.nis),
    student_name: clean(s.nama, 160),
    class_name: normClass(s.kelas) || "TANPA-KELAS",
    identity_method: m.method,
    answers: v.answers,
    domain_scores: v.domainScores,
    knowledge_correct: v.knowledgeCorrect,
    consent_version: CONSENT_VERSION
  };
  const r = await sbFetch(config, "/rest/v1/" + TABLE, {
    method: "POST",
    headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
    body: JSON.stringify(row)
  });
  if (r.status === 409) return res.status(409).json({ success: false, code: "ALREADY_SUBMITTED", message: "Asesmen untuk siswa ini sudah pernah dikirim. Jawaban tidak dapat diubah; hubungi guru bila perlu koreksi." });
  if (r.status === 404 || r.status === 400) {
    const t = await r.text();
    if (/relation|schema cache|does not exist|PGRST20/i.test(t) || r.status === 404) return res.status(503).json({ success: false, code: "SCHEMA_MISSING", message: "Penyimpanan asesmen belum siap. Hubungi guru/IT sekolah." });
    return res.status(400).json({ success: false, message: "Data ditolak oleh penyimpanan." });
  }
  if (!r.ok) throw new Error("Gagal menyimpan asesmen: " + (await r.text()).slice(0, 200));
  return res.status(201).json({ success: true, message: "Terima kasih, " + s.nama + ". Asesmen berhasil disimpan.", nama: s.nama, kelas: row.class_name });
}

async function results(req, res, config) {
  const sc = session(req);
  if (sc.error) return res.status(sc.error[0]).json({ success: false, message: sc.error[1] });
  const q = req.query || {};
  const year = /^\d{4}\/\d{4}$/.test(String(q.tahun || "")) ? String(q.tahun) : academicYear();
  const kelas = normClass(q.kelas || "");
  if (kelas && !sc.isAdmin && !sc.classes.includes(kelas)) return res.status(403).json({ success: false, message: "Tidak memiliki akses ke kelas yang diminta." });
  const params = new URLSearchParams({ select: "id,academic_year,nis,student_name,class_name,identity_method,answers,domain_scores,knowledge_correct,submitted_at", order: "class_name.asc,student_name.asc", limit: "2000" });
  params.set("academic_year", "eq." + year);
  if (kelas) params.set("class_name", "eq." + kelas);
  else if (!sc.isAdmin) params.set("class_name", "in.(" + sc.classes.map((c) => '"' + c.replace(/["\\]/g, "") + '"').join(",") + ")");
  const r = await sbFetch(config, "/rest/v1/" + TABLE + "?" + params.toString());
  if (r.status === 404 || r.status === 400) return res.status(503).json({ success: false, code: "SCHEMA_MISSING", message: "Tabel asesmen belum tersedia. Jalankan docs/sql/digital-skill-assessments.sql di Supabase." });
  if (!r.ok) throw new Error("Gagal membaca asesmen: " + (await r.text()).slice(0, 200));
  let rows = await r.json();
  if (!sc.isAdmin) rows = rows.filter((x) => sc.classes.includes(normClass(x.class_name)));
  return res.status(200).json({ success: true, tahun: year, scope: sc.isAdmin ? "semua" : "kelas-penugasan", total: rows.length, data: rows });
}

module.exports = async function handler(req, res) {
  try {
    const config = supabaseConfig();
    if (!config) return res.status(503).json({ success: false, code: "NOT_CONFIGURED", message: "Penyimpanan asesmen belum dikonfigurasi." });
    if (req.method === "POST") return await submit(req, res, config);
    if (req.method === "GET") return await results(req, res, config);
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ success: false, message: "Metode tidak didukung." });
  } catch (e) {
    console.error("digital-skill-assessment:", e && e.message);
    return res.status(500).json({ success: false, message: "Terjadi kesalahan server." });
  }
};
Object.assign(module.exports, { _validateAnswers: validateAnswers, _matchStudent: matchStudent, _academicYear: academicYear, _ENUMS: ENUMS, _MULTI: MULTI, _KNOWLEDGE: KNOWLEDGE, _DOMAINS: DOMAINS });
