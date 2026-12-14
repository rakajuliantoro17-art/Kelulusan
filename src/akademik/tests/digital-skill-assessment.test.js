"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const api = require("../api/digital-skill-assessment");
const { signToken } = require("../../kesiswaan/api/admin-auth");

function validBody(over) {
  const b = {
    fullName: "Budi Santoso", studentNumber: "12345", consent: true,
    workIdea: "poster", hope: "", specialNeeds: "",
    activities: [api._MULTI.activities.options[0]],
    interests: [api._MULTI.interests.options[1], api._MULTI.interests.options[2]],
    barriers: [api._MULTI.barriers.options[0]]
  };
  for (const [k, o] of Object.entries(api._ENUMS)) b[k] = o[0];
  for (let i = 1; i <= 12; i++) b["scale_" + String(i).padStart(2, "0")] = 3;
  api._KNOWLEDGE.forEach((q) => { b[q.key] = q.correct; });
  return Object.assign(b, over || {});
}

test("jawaban valid menghasilkan skor domain dan nilai pemahaman", () => {
  const v = api._validateAnswers(validBody({ scale_02: 5, scale_03: 1 }));
  assert.ok(!v.error, v.error);
  assert.equal(v.knowledgeCorrect, 4);
  assert.equal(v.domainScores.safety, 3);
  assert.equal(v.domainScores.information, 3);
  assert.equal(Object.keys(v.domainScores).length, 8);
});

test("validasi menolak skala di luar 1-5, opsi asing, minat >3, dan tanpa persetujuan", () => {
  assert.ok(api._validateAnswers(validBody({ scale_01: 6 })).error);
  assert.ok(api._validateAnswers(validBody({ scale_01: "" })).error);
  assert.ok(api._validateAnswers(validBody({ device: "Kulkas" })).error);
  assert.ok(api._validateAnswers(validBody({ interests: api._MULTI.interests.options.slice(0, 4) })).error);
  assert.ok(api._validateAnswers(validBody({ interests: [api._MULTI.interests.exclusive, api._MULTI.interests.options[0]] })).error);
  assert.ok(api._validateAnswers(validBody({ consent: false })).error);
  assert.ok(api._validateAnswers(validBody({ know_01: "bebas" })).error);
});

test("jawaban salah soal pemahaman dihitung, tidak ditolak", () => {
  const v = api._validateAnswers(validBody({ know_04: "Mengedit video" }));
  assert.equal(v.knowledgeCorrect, 3);
});

const LIST = [
  { nis: "12345", nisn: "0099887766", nama: "Budi Santoso", kelas: "X-1" },
  { nis: "22222", nisn: "", nama: "Siti Aminah", kelas: "XI-2" }
];

test("identitas: NIS atau NISN + nama harus cocok; data berasal dari server", () => {
  assert.equal(api._matchStudent(LIST, "0099887766", "budi  santoso").method, "nisn+nama");
  assert.equal(api._matchStudent(LIST, "12345", "BUDI SANTOSO").method, "nis+nama");
  assert.equal(api._matchStudent(LIST, "22222", "Siti Aminah").student.kelas, "XI-2");
});

test("identitas: nomor benar tapi nama salah, atau nomor asing, ditolak dengan pesan sama", () => {
  const a = api._matchStudent(LIST, "12345", "Orang Lain");
  const b = api._matchStudent(LIST, "99999", "Budi Santoso");
  assert.ok(a.error && b.error);
  assert.equal(a.error, b.error);
  assert.ok(api._matchStudent(LIST, "12", "Budi").error);
  assert.ok(api._matchStudent(LIST, "", "").error);
});

test("tahun ajaran mengikuti bulan", () => {
  assert.equal(api._academicYear(new Date("2026-12-14T00:00:00Z")), "2026/2027");
  assert.equal(api._academicYear(new Date("2027-03-01T00:00:00Z")), "2026/2027");
});

function mkRes() {
  const r = { code: 0, body: null, status(c) { r.code = c; return r; }, json(b) { r.body = b; return r; }, setHeader() {} };
  return r;
}

test("GET hasil: tanpa sesi 401; tanpa konfigurasi Supabase 503", async () => {
  process.env.ADMIN_SESSION_SECRET = "x".repeat(40);
  process.env.ADMIN_USERNAME = "admin";
  process.env.ADMIN_PASSWORD = "p".repeat(20);
  delete process.env.SUPABASE_URL; delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.SUPABASE_SECRET_KEY; delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  const r0 = mkRes();
  await api({ method: "GET", headers: {}, query: {} }, r0);
  assert.equal(r0.code, 503);
  process.env.SUPABASE_URL = "https://example.invalid"; process.env.SUPABASE_SECRET_KEY = "sb_secret_x";
  const r1 = mkRes();
  await api({ method: "GET", headers: {}, query: {} }, r1);
  assert.equal(r1.code, 401);
});

test("GET hasil: trainer hanya kelasnya; kelas lain 403; trainer tanpa kelas 403", async () => {
  const calls = [];
  const realFetch = global.fetch;
  global.fetch = async (url) => { calls.push(String(url)); return { ok: true, status: 200, json: async () => [
    { class_name: "X-1", nis: "1" }, { class_name: "X-2", nis: "2" }] }; };
  try {
    const trainer = signToken({ u: "guru1", n: "Guru", r: "digital-kelas", k: ["X-1"], exp: Math.floor(Date.now() / 1000) + 600 });
    const rq = (q, tok) => ({ method: "GET", headers: { authorization: "Bearer " + tok }, query: q });
    const r1 = mkRes(); await api(rq({}, trainer), r1);
    assert.equal(r1.code, 200);
    assert.deepEqual(r1.body.data.map((x) => x.class_name), ["X-1"]);
    assert.match(calls[0], /class_name=in\./);
    const r2 = mkRes(); await api(rq({ kelas: "X-2" }, trainer), r2);
    assert.equal(r2.code, 403);
    const nokelas = signToken({ u: "guru2", n: "G", r: "digital-kelas", k: [], exp: Math.floor(Date.now() / 1000) + 600 });
    const r3 = mkRes(); await api(rq({}, nokelas), r3);
    assert.equal(r3.code, 403);
  } finally { global.fetch = realFetch; }
});

test("halaman hasil staf memakai login admin/trainer dan tidak memakai innerHTML untuk data", () => {
  const fs = require("fs"), path = require("path");
  const page = fs.readFileSync(path.join(__dirname, "../pages/asesmen-skill-hasil.html"), "utf8");
  const js = fs.readFileSync(path.join(__dirname, "../js/asesmen-skill-hasil.js"), "utf8");
  assert.match(page, /data-require-role="komisi,digital-kelas"/);
  assert.doesNotMatch(js, /innerHTML/);
  assert.match(js, /formula injection/i);
});

test("POST submit: identitas dari server, kelas dari data sekolah, duplikat 409, nama salah 403", async () => {
  const sync = require("../api/_lib/siswa-sync");
  const realAmbil = sync.ambilSiswa, realFetch = global.fetch;
  sync.ambilSiswa = async () => ({ list: LIST, sumber: "test" });
  process.env.SUPABASE_URL = "https://example.invalid"; process.env.SUPABASE_SECRET_KEY = "sb_secret_x";
  let sent = null, status = 201;
  global.fetch = async (url, opt) => { sent = JSON.parse(opt.body); return { ok: status < 300, status, text: async () => "" }; };
  try {
    const post = (b, ip) => ({ method: "POST", headers: { "x-forwarded-for": ip }, body: b });
    // klien mengirim kelas/nama palsu: harus diabaikan
    const r1 = mkRes(); await api(post(validBody({ kelas: "XII-9", class_name: "XII-9", nis: "999" }), "1.1.1.1"), r1);
    assert.equal(r1.code, 201);
    assert.equal(sent.nis, "12345"); assert.equal(sent.class_name, "X-1"); assert.equal(sent.student_name, "Budi Santoso");
    status = 409;
    const r2 = mkRes(); await api(post(validBody(), "2.2.2.2"), r2);
    assert.equal(r2.code, 409); assert.equal(r2.body.code, "ALREADY_SUBMITTED");
    const r3 = mkRes(); await api(post(validBody({ fullName: "Bukan Budi" }), "3.3.3.3"), r3);
    assert.equal(r3.code, 403);
    const r4 = mkRes(); await api(post(validBody({ scale_01: 9 }), "4.4.4.4"), r4);
    assert.equal(r4.code, 400);
  } finally { sync.ambilSiswa = realAmbil; global.fetch = realFetch; }
});
