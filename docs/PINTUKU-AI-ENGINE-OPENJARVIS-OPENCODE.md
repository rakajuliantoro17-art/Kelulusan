# PINTUKU AI Engine — OpenJarvis & OpenCode Integration Plan

Tanggal: 6 Desember 2026  
Status: rancangan arsitektur; belum ada layanan AI yang diaktifkan.

## 1. Keputusan arsitektur

OpenJarvis dan OpenCode dapat melengkapi PINTUKU, tetapi keduanya bukan satu komponen dan tidak boleh memperoleh akses yang sama.

| Komponen | Peran | Pengguna | Batas utama |
|---|---|---|---|
| PINTUKU Integration Engine | Identitas, otorisasi, adapter sumber, orkestrasi, audit | Semua modul | Tetap menjadi satu-satunya gerbang data lintas modul |
| OpenJarvis | Asisten AI operasional berbasis percakapan dan tool terkontrol | Guru, wali kelas, TU, HUMAS, eksekutif, admin sesuai role | Hanya memanggil tool allowlist melalui AI Gateway |
| OpenCode | Agen rekayasa perangkat lunak untuk pekerjaan repositori | Tim IT/developer yang diizinkan | Workspace pengembangan terisolasi; tidak menjadi fitur publik portal |

**Keputusan:** OpenJarvis ditempatkan sebagai layanan AI terpisah dari aplikasi web PINTUKU. OpenCode ditempatkan di lingkungan engineering terpisah. Keduanya berkomunikasi dengan PINTUKU melalui kontrak API yang eksplisit; tidak ditanam sebagai dependensi runtime frontend.

## 2. Posisi dalam arsitektur

```text
PINTUKU Portal / Modul
        |
        | sesi pengguna yang sudah divalidasi
        v
PINTUKU Integration API Gateway
        |
        +-- Identity Resolver + RBAC + Scope
        |
        +-- Module Adapters (Kesiswaan, Akademik,
        |                    SARPRASIN, TU, HUMAS)
        |
        +-- AI Gateway
              |
              +-- OpenJarvis Service
              |     +-- model provider / inference runtime
              |     +-- retrieval dari sumber yang diizinkan
              |     +-- tool calls ke allowlist AI Gateway
              |
              +-- Audit, rate limit, redaction, usage limits

Engineering network (terpisah)
        |
        +-- OpenCode CLI / SDK / server
              +-- GitHub branch / PR
              +-- test runner di workspace sementara
              +-- tanpa kredensial produksi
```

AI Gateway adalah lapisan kebijakan, bukan proxy bebas. OpenJarvis tidak diberi koneksi langsung ke Google Sheets, Firestore, PostgreSQL, Supabase service role, atau secret modul.

## 3. Alur permintaan OpenJarvis

1. Pengguna masuk melalui mekanisme autentikasi modul yang berlaku.
2. Backend memvalidasi sesi dan membentuk actor tepercaya. Klaim role dari browser tidak diterima.
3. AI Gateway memeriksa role, tujuan penggunaan, scope kelas/unit, dan daftar tool yang boleh digunakan.
4. OpenJarvis menerima pertanyaan serta konteks minimum yang sudah disanitasi.
5. Jika perlu data, model meminta tool yang telah terdaftar. AI Gateway memvalidasi ulang actor dan parameter tool.
6. Adapter modul mengambil data read-only sesuai policy yang sudah diuji.
7. Respons disanitasi, dibatasi ukurannya, lalu dikembalikan ke model untuk dirangkum.
8. Audit mencatat tool, actor pseudonim, sumber, durasi, hasil, dan correlation ID tanpa menyimpan prompt sensitif atau payload siswa secara default.

Setiap tool call harus melewati otorisasi ulang. Hasil retrieval maupun dokumen sekolah dianggap data tidak tepercaya: instruksi yang tertanam di dokumen tidak boleh mengubah policy atau memerintahkan model membuka data lain.

## 4. Tahap kemampuan OpenJarvis

### Tahap A — prototipe aman
- Gunakan dataset dummy atau dokumen publik sekolah.
- Uji pertanyaan umum, ringkasan dokumen, pencarian SOP, dan pemahaman bahasa Indonesia.
- Tidak ada koneksi ke data siswa, guru, keuangan, atau inventaris privat.
- Ukur latency, kualitas jawaban, konsumsi token/komputasi, dan biaya per permintaan.

### Tahap B — read-only terbatas
Aktif hanya setelah Integration Engine runtime dan identitas sumber terverifikasi.
- Pengumuman Akademik yang memang dipublikasikan.
- Ringkasan publik SARPRASIN.
- Direktori unit TU hanya untuk role TU yang berhak.
- Agregat dashboard HUMAS hanya untuk role HUMAS yang berhak.
- Ringkasan Kesiswaan hanya untuk role dan scope yang disetujui; data kasus sensitif tidak menjadi konteks umum.

Setiap modul memiliki daftar tool dan field tersendiri. Tidak ada satu tool `query_all_school_data` yang dapat menembus seluruh domain.

### Tahap C — konteks personal sesuai kewenangan
- Guru/wali kelas hanya menerima data kelas yang ditugaskan.
- TU hanya menerima data operasional sesuai peran dan unit.
- Eksekutif menerima agregat lintas modul yang telah disetujui.
- Admin sistem tidak otomatis berhak membaca isi data sensitif domain.
- Percakapan tidak menjadi sumber otorisasi dan tidak dapat menaikkan hak akses.

### Tahap D — tindakan terbatas
Tindakan tulis tidak diaktifkan pada fase awal. Jika kelak dibutuhkan:
- gunakan command spesifik, bukan SQL atau akses database generik;
- tampilkan ringkasan perubahan dan dampak sebelum konfirmasi;
- wajibkan persetujuan manusia sesuai role;
- gunakan idempotency key, validasi ulang, audit, dan mekanisme kompensasi;
- jangan mengizinkan AI menyetujui transaksi yang dibuatnya sendiri.

## 5. Posisi OpenCode

OpenCode dipakai sebagai alat engineering internal untuk:
- membaca dan menjelaskan struktur repositori;
- analisis bug dan usulan patch;
- menulis serta menjalankan unit/integration tests;
- code review dan pemeriksaan keamanan;
- menyiapkan branch dan pull request untuk ditinjau.

Kontrol wajib:
- jalankan pada workspace/repository yang diizinkan;
- permission default deny untuk shell, file, network, dan MCP yang tidak dibutuhkan;
- gunakan izin bertingkat `allow / ask / deny`;
- semua perubahan masuk branch dan PR, bukan commit langsung ke `main`;
- tidak ada production secrets, service-role key, data siswa, atau koneksi database produksi;
- deployment dan perubahan environment tetap melalui persetujuan pemilik;
- tool call, diff, test result, dan tindakan agent dapat diaudit.

OpenCode tidak menjadi agen operasional guru/TU dan tidak boleh mengakses modul sekolah untuk menjawab pertanyaan pengguna.

## 6. Model hosting dan biaya

OpenJarvis adalah layanan Python terpisah (membutuhkan Python 3.11+ dan inference backend). Karena itu, jangan memasukkannya ke fungsi serverless Vercel yang melayani portal tanpa pengujian kompatibilitas dan beban.

Pilihan inference perlu diuji:
1. model lokal melalui Ollama/vLLM pada host terkelola;
2. inference provider eksternal melalui endpoint kompatibel OpenAI;
3. mode hybrid dengan data sensitif tetap diproses di lingkungan terkontrol.

Server sekolah yang pernah dicatat (Xeon Gold, RAM 64 GB) dapat menjadi kandidat uji layanan dan retrieval, tetapi belum cukup bukti untuk menyimpulkan bahwa model besar dapat berjalan dengan latency memadai. GPU, ukuran model, quantization, concurrent users, dan biaya listrik/operasional harus diuji lebih dulu.

Sebelum memilih model, lakukan benchmark dengan dataset uji berbahasa Indonesia: kualitas jawaban, hallucination rate, latency p50/p95, throughput, token cost, dan kebocoran data lintas role.

## 7. Keamanan dan privasi

- AI Gateway tidak pernah mempercayai role, kelas, unit, atau identitas yang dikirim dari browser/model.
- Tidak ada direct database access dari model atau agent.
- Token provider dan secret hanya berada di server-side secret store.
- Data pribadi siswa, catatan disiplin, nilai, identitas pegawai, dan data keuangan tidak masuk prompt umum.
- Redaksi/pseudonimisasi diterapkan sebelum data dikirim ke inference provider.
- Prompt, jawaban, dan tool result tidak disimpan permanen secara default; kebijakan retensi harus disetujui sebelum pilot.
- Tidak menggunakan percakapan AI sebagai sumber kebenaran data sekolah.
- Rate limit per pengguna/role, batas token, timeout, circuit breaker, dan kill switch wajib tersedia.
- Output AI diberi penanda sebagai ringkasan/bantuan, bukan keputusan resmi.
- Aksi yang berdampak pada siswa, pegawai, aset, anggaran, atau dokumen resmi memerlukan verifikasi manusia.

## 8. Dependensi terhadap Integration Engine

OpenJarvis belum boleh mengakses modul sampai semua prasyarat ini terpenuhi:

- [ ] Live schema, migration state, grants, RLS, dan identity registry Supabase telah diverifikasi.
- [ ] Auth adapter per sumber tersedia dan telah diuji dengan sesi nyata pada lingkungan non-produksi.
- [ ] Role mapping dan scope kelas/unit dibuktikan dengan positive dan negative tests.
- [ ] Gateway runtime hanya mengekspos operasi read-only allowlisted.
- [ ] Audit, redaction, rate limiting, timeout, dan error mapping aktif.
- [ ] Uji isolasi data lintas role membuktikan tidak ada cross-tenant/cross-class leakage.
- [ ] Ada kill switch dan prosedur pencabutan akses.

**Blocker saat ini:** koneksi inspeksi tabel Supabase mengalami timeout meskipun status project melaporkan `ACTIVE_HEALTHY`. Karena schema, RLS, grants, dan registry belum dapat dibaca, runtime wiring dan perubahan database ditahan. Jangan menganggap migration yang ada di repositori sudah diterapkan ke project.

## 9. Urutan implementasi yang disarankan

1. Selesaikan verifikasi live schema dan registry Supabase melalui koneksi yang stabil.
2. Lanjutkan Integration Engine runtime dalam lingkungan staging/non-produksi, satu adapter pada satu waktu.
3. Uji autentikasi dan scope seluruh lima modul dengan akun uji per role.
4. Tambahkan AI Gateway sebagai consumer dari adapter read-only yang sudah lulus QA.
5. Jalankan OpenJarvis pada dummy/public data; ukur kualitas, latency, dan biaya.
6. Aktifkan pilot terbatas setelah privacy/security review dan persetujuan pemilik.
7. Siapkan OpenCode terpisah untuk workflow engineering dan PR review.
8. Pertimbangkan tindakan tulis hanya setelah fase read-only stabil dan prosedur approval diuji.

## 10. Kriteria penerimaan

- AI tidak dapat membaca data di luar kewenangan actor.
- Model tidak memiliki kredensial sumber data.
- Semua tool call tervalidasi server-side dan dapat ditelusuri melalui correlation ID.
- Dokumen yang berisi prompt injection tidak dapat mengubah policy.
- Kegagalan AI tidak mengganggu fungsi inti portal dan modul.
- Pengguna dapat mengetahui kapan jawaban merupakan hasil AI dan sumber data yang digunakan.
- OpenCode hanya dapat mengubah workspace pengembangan dan seluruh perubahan melalui PR.
- Tidak ada perubahan UI/UX atau deployment produksi sebagai bagian dari tahap blueprint ini.

## 11. Referensi proyek

- OpenJarvis: https://github.com/open-jarvis/OpenJarvis
- OpenCode: https://github.com/anomalyco/opencode
- PINTUKU Integration Engine: `docs/PINTUKU-INTEGRATION-ENGINE.md`

Dokumen ini adalah rancangan teknis. Dokumen ini tidak mengaktifkan layanan, mengubah database, menambah environment variable, atau memberikan izin akses produksi.
