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


## 12. HUMAS Communication Engine — n8n dan Nod

### 12.1 Klarifikasi repositori dan keputusan produk

URL `https://github.com/n8n-io/nod` adalah repositori **Nod**, bukan platform otomasi workflow **n8n**. Keduanya merupakan produk berbeda dan tidak boleh dipertukarkan dalam rancangan implementasi.

| Komponen | Peran yang disarankan | Bukan untuk |
|---|---|---|
| n8n (`https://github.com/n8n-io/n8n`) | Orkestrasi workflow HUMAS: jadwal, antrean, retry, integrasi kanal, dan sinkronisasi status | Menjadi sumber otorisasi atau pemilik data wali murid |
| Nod (`https://github.com/n8n-io/nod`) | Asisten desktop/operator opsional untuk membantu menyiapkan, meninjau, atau menjalankan tugas yang disetujui operator | Mesin broadcast massal, backend selalu aktif, atau pemegang akses database wali murid |
| OpenJarvis | Asisten percakapan berbasis tool allowlist untuk membantu menyusun dan merangkum komunikasi | Mengirim pesan tanpa approval dan validasi penerima |
| PINTUKU Integration Gateway | Identitas actor, otorisasi penerima, persetujuan, validasi payload, audit, dan batas akses | Dilewati oleh workflow atau agent |

**Keputusan arsitektur:** gunakan n8n sebagai kandidat workflow engine HUMAS. Nod hanya opsi pendamping operator setelah evaluasi keamanan dan kesiapan platform. Nod bukan pengganti n8n. Tidak ada integrasi yang diaktifkan oleh dokumen ini.

### 12.2 Posisi arsitektur

```text
HUMAS Dashboard (PINTUKU)
        |
        v
PINTUKU Integration Gateway
  |-- validasi sesi dan actor
  |-- role + scope penerima
  |-- approval dan policy pengiriman
  |-- template/payload validation
  |-- idempotency + audit
        |
        v
n8n Workflow Engine (private network)
  |-- schedule / webhook trigger
  |-- queue, retry, backoff
  |-- provider adapter
  |-- delivery status + response callback
        |
        +--> WhatsApp Business Platform (official API)
        +--> Email provider
        +--> Kanal lain yang disetujui sekolah

Operator assistant (opsional):
Nod / OpenJarvis
        |
        +--> hanya melalui HUMAS Gateway tools
             tidak ada akses langsung ke database penerima
```

n8n tidak boleh menentukan sendiri siapa yang berhak menerima pesan. Gateway harus memberikan daftar penerima yang sudah disaring berdasarkan actor, tujuan, kelas/kelompok, dan persetujuan. Workflow hanya memproses job bertanda tangan/beridentitas yang valid dan tidak menerima query bebas untuk mengambil seluruh kontak.

### 12.3 Use case HUMAS tahap awal

1. Pengumuman sekolah kepada wali murid berdasarkan kelas atau kelompok yang berwenang.
2. Undangan rapat wali murid, sosialisasi, dan kegiatan sekolah.
3. Konfirmasi kehadiran/RSVP dan rekap respons.
4. Pengingat agenda dan perubahan jadwal.
5. Komunikasi kepada instansi, mitra, komite, alumni, dan pemangku kepentingan eksternal.
6. Monitoring status antrean, terkirim, gagal, respons, dan kebutuhan tindak lanjut.
7. Laporan komunikasi per kegiatan/periode, termasuk jumlah penerima dan status pengiriman.

### 12.4 Alur pengiriman yang wajib

1. Petugas HUMAS membuat draft berdasarkan template atau menulis pesan baru.
2. Actor memilih tujuan komunikasi dan kelompok penerima yang tersedia sesuai scope-nya.
3. Gateway memvalidasi sumber kontak, status izin/landasan komunikasi, jumlah penerima, kanal, dan batas frekuensi.
4. Sistem menampilkan preview pesan, jumlah penerima, contoh penerima, jadwal, serta estimasi batch.
5. Pejabat/petugas berwenang menyetujui pengiriman sesuai matriks kewenangan sekolah.
6. Gateway membuat job dengan idempotency key dan metadata approval; n8n menerima job terbatas tersebut.
7. n8n mengirim melalui kanal resmi, menerapkan rate limit dan retry terkontrol.
8. Provider callback memperbarui status pengiriman/respons melalui endpoint Gateway yang tervalidasi.
9. HUMAS Dashboard menampilkan hasil dan audit trail.

Pesan massal tidak boleh dikirim hanya karena agent menyarankannya. AI boleh membantu menyusun draft atau merangkum respons, tetapi tidak boleh mengesahkan penerima maupun menyetujui pengiriman.

### 12.5 Kanal dan kepatuhan

- Untuk WhatsApp, prioritaskan **WhatsApp Business Platform/Cloud API resmi**, bukan otomasi WhatsApp Web atau akun personal.
- Ketersediaan fitur template, kategori pesan, opt-in, jendela layanan, rate limit, biaya, dan verifikasi akun harus dikonfirmasi terhadap kebijakan Meta/provider yang berlaku saat implementasi.
- Nomor wali murid harus berasal dari sumber data sekolah yang sah dan memiliki dasar pemrosesan/izin komunikasi yang sesuai. Jangan mengimpor kontak pribadi dari perangkat petugas.
- Sediakan mekanisme koreksi nomor, opt-out bila relevan, daftar blokir, dan pencatatan preferensi kanal.
- Untuk email, gunakan akun/domain institusi dan kontrol SPF, DKIM, DMARC sesuai konfigurasi domain.
- Hindari menyertakan nilai, catatan disiplin, data kesehatan, atau informasi pribadi sensitif pada pesan massal. Arahkan penerima ke kanal autentikasi bila informasi individual diperlukan.
- Simpan hanya metadata komunikasi yang diperlukan; tetapkan retensi dan akses laporan.

### 12.6 Reliability dan kontrol operasional

- n8n dijalankan sebagai layanan server terkelola/private, bukan pada browser petugas. Untuk skala produksi, evaluasi queue mode, worker, database persistence, backup, monitoring, dan high availability sesuai volume terukur.
- Gunakan webhook authentication/signature, TLS, secret store, network allowlist, dan credential terpisah per provider.
- Terapkan idempotency, deduplication, retry dengan exponential backoff, dead-letter/failure queue, timeout, dan batas batch.
- Pisahkan status `queued`, `processing`, `accepted`, `sent`, `delivered`, `read` (jika tersedia), `failed`, dan `replied`; jangan menyamakan respons HTTP sukses dengan pesan yang sudah diterima penerima.
- Buat kill switch per kanal dan global; petugas dapat menghentikan batch yang belum diproses.
- Audit minimal mencakup actor, approver, tujuan, template/version, jumlah penerima, provider message ID, waktu, status, retry, dan correlation ID. Hindari menyimpan isi pesan/payload pribadi lebih lama dari kebutuhan.
- n8n credential tidak boleh memiliki akses langsung ke seluruh tabel HUMAS, kontak, atau data siswa. Gunakan Gateway sebagai satu-satunya sumber job dan data penerima.

### 12.7 Tahapan implementasi

**H0 — desain dan data dummy**
- Tetapkan jenis komunikasi, matriks role/approval, template, dan definisi status.
- Buat workflow n8n dengan penerima dummy dan provider mock.
- Uji duplicate prevention, retry, timeout, callback, kill switch, serta audit.

**H1 — pilot kanal terbatas**
- Pilih satu use case non-sensitif dan satu kelompok uji yang menyetujui pilot.
- Gunakan kanal resmi, daftar penerima yang diverifikasi, approval manusia, dan batas batch kecil.
- Ukur delivery rate, failure rate, response rate, latency, biaya per pesan, dan beban operasional.

**H2 — perluasan terkontrol**
- Tambahkan use case/kelompok setelah evaluasi pilot.
- Integrasikan laporan status ke HUMAS Dashboard melalui Gateway.
- Uji pemulihan kegagalan provider dan pencabutan akses.

**H3 — asisten operator**
- Evaluasi Nod dan/atau OpenJarvis untuk membuat draft, merangkum respons, dan membantu pencarian SOP.
- Semua tindakan tetap menggunakan tool Gateway yang sama; tidak ada akses langsung ke kontak atau izin kirim.

### 12.8 Kriteria penerimaan HUMAS Communication Engine

- Petugas tidak dapat mengirim ke kelas/kelompok di luar kewenangannya.
- Job tanpa approval yang valid ditolak Gateway.
- Retry tidak menyebabkan pesan ganda.
- Status provider disinkronkan secara autentik dan dapat ditelusuri.
- Pengiriman dapat dihentikan melalui kill switch.
- Nomor kontak dan konten sensitif tidak terekspos ke agent atau workflow di luar kebutuhan minimum.
- Pengiriman menggunakan kanal resmi dan kebijakan provider yang berlaku.
- Pilot menggunakan data dummy/kelompok uji sebelum perluasan.
- Tidak ada perubahan UI/UX, database produksi, secret, environment, atau deployment produksi dalam tahap blueprint ini.

### 12.9 Referensi

- Nod (repositori yang ditanyakan): https://github.com/n8n-io/nod
- n8n Workflow Automation: https://github.com/n8n-io/n8n
- n8n Webhook documentation: https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.webhook/
- n8n queue mode: https://docs.n8n.io/hosting/scaling/queue-mode/
- WhatsApp Business Platform: https://developers.facebook.com/docs/whatsapp/

Dokumen ini memperluas rancangan arsitektur saja. Tidak membuat workflow aktif, mengirim pesan, menghubungkan nomor wali murid, menyimpan credential provider, atau mengaktifkan Nod/n8n.
