# Digital Kelas — Rencana Implementasi Produksi

Status: persiapan teknis; belum mengaktifkan penerimaan asesmen.

## Tujuan

Menyediakan alur Digital Kelas di PINTUKU tanpa Google Forms:
1. Siswa mengisi asesmen awal pada halaman Identifikasi Skill.
2. Jawaban tersimpan permanen di backend.
3. Admin dapat melihat seluruh data dan rekap.
4. Guru Digital Kelas hanya dapat melihat kelas yang ditugaskan.
5. Data dapat difilter dan diekspor oleh peran yang berwenang.

Asesmen ini adalah instrumen pemetaan internal sekolah. Dokumen ini tidak menyatakan bahwa butir asesmen telah divalidasi atau disahkan sebagai instrumen resmi ITS/UNICEF.

## Kondisi terverifikasi

- Halaman native tersedia: `src/akademik/pages/identifikasi-skill.html`.
- Logika penonaktifan pengiriman tersedia: `src/akademik/js/identifikasi-skill.js`.
- Delapan domain penilaian diri telah tercantum di halaman.
- Shell Akademik memuat `admin-auth.js`.
- Autentikasi admin Akademik menggunakan token HMAC dari endpoint `/api/admin-auth`.
- `verifyAdmin()` hanya mengesahkan akun admin. Token peran lain secara eksplisit ditolak.
- API Akademik didispatch melalui `src/server/api/akademik.js`.
- Autentikasi Kesiswaan menyediakan token HMAC berisi peran dan daftar kelas (`k`); `verifyAdmin(req, need)` dapat memverifikasi token tersebut di server.
- Role eksplisit `digital-kelas` (alias `digitalkelas`, `trainer-digital-kelas`, `digital-skill`) telah ditambahkan ke parser peran Kesiswaan. Penugasan kelas tetap dibatasi melalui kolom Kelas pada akun guru; role ini belum otomatis memberi akses ke data sampai endpoint menerapkan `verifyAdmin` dan filter kelas.
- Database Supabase project `cnctlcpqpgqtbhgyocjq` berstatus ACTIVE_HEALTHY, tetapi operasi baca tabel dan daftar migrasi mengalami connection timeout pada pemeriksaan terakhir.

## Prinsip keamanan yang wajib dipenuhi

- Jangan menerima `student_id`, NIS/NISN, nama, atau kelas sebagai identitas tepercaya hanya karena dikirim dari browser.
- Identitas siswa harus berasal dari sesi login tervalidasi atau proses pencocokan data sekolah yang server-side.
- Admin dan guru harus diverifikasi di server. Menyembunyikan menu di UI bukan kontrol akses.
- Guru hanya boleh membaca respons siswa dalam daftar kelas yang ditugaskan kepadanya.
- Siswa tidak boleh membaca respons siswa lain.
- Respons asesmen bersifat immutable setelah submit untuk akun siswa; koreksi harus melalui alur administratif yang tercatat.
- Gunakan validasi server, pembatasan ukuran payload, rate limit, idempotency/unique constraint, dan audit log.
- Jangan simpan token, password, service-role key, atau secret di source code/browser.
- Jangan fallback ke localStorage, Google Sheets, atau mock data sebagai penyimpanan permanen.

## Model data yang diusulkan — menunggu inspeksi schema aktual

Nama tabel berikut bersifat usulan, bukan pernyataan bahwa tabel tersebut sudah ada.

### `digital_skill_assessments`
- `id` UUID primary key
- `student_id` FK ke identitas siswa yang sudah ada
- `academic_year` text
- `submitted_at` timestamptz
- `device`, `internet_access`, `study_time`
- `apps_used` jsonb
- `creation_frequency` text
- `skill_information`, `skill_safety`, `skill_productivity`, `skill_design`, `skill_video`, `skill_ai`, `skill_coding`, `skill_collaboration` smallint dengan rentang 1–4
- `learning_interest`, `portfolio_description`, `support_needs` text
- `consent_version` text dan `consented_at` timestamptz

### Relasi penugasan guru
Gunakan tabel penugasan kelas yang sudah ada bila tersedia. Jika belum ada, buat relasi eksplisit guru–kelas setelah sumber identitas dan peran diverifikasi. Jangan membuat sistem identitas guru kedua yang terpisah dari PINTUKU.

### Audit
Catat aksi baca/ekspor admin dan guru, perubahan penugasan, serta koreksi administratif. Hindari menyalin seluruh jawaban pribadi ke log.

## API yang direncanakan

- `POST /api/akademik/digital-skill/submit`: siswa terautentikasi mengirim asesmen; server menetapkan identitas dari sesi.
- `GET /api/akademik/digital-skill/results`: admin mendapat seluruh data; guru mendapat data kelas yang ditugaskan saja.
- `GET /api/akademik/digital-skill/summary`: agregasi per kelas, domain, dan periode.
- `GET /api/akademik/digital-skill/export`: ekspor dengan cakupan akses yang sama dengan endpoint hasil.

Semua endpoint harus menggunakan autentikasi dan otorisasi server-side. Kontrak final menyesuaikan pola autentikasi PINTUKU yang benar-benar tersedia setelah inspeksi.

## Dashboard

### Admin
- KPI jumlah peserta, tingkat pengisian, rerata domain.
- Filter tahun ajaran, kelas, dan status pengisian.
- Detail per siswa dan tampilan delapan domain.
- Ekspor CSV/XLSX dengan audit log.

### Guru Digital Kelas
- Hanya kelas yang ditugaskan.
- Rekap kelas, progres pengisian, distribusi domain.
- Detail peserta di kelas yang menjadi kewenangannya.
- Ekspor terbatas pada kelas penugasan.

## Urutan pengerjaan

1. Pulihkan koneksi Supabase dan inventarisasi tabel, migration, auth, RLS, serta relasi siswa/guru/kelas. (Masih terblokir: koneksi SQL mengalami timeout meskipun status proyek ACTIVE_HEALTHY.)
2. Cocokkan model data usulan dengan schema yang sudah ada; hindari tabel duplikat.
3. Gunakan token Kesiswaan untuk admin/guru; tetapkan akun trainer dengan role `digital-kelas` dan daftar kelas pada kolom Kelas. Sesi siswa masih memerlukan desain identitas/claim terverifikasi sebelum submit dibuka.
4. Implementasikan migration non-destruktif dan kebijakan RLS setelah schema tervalidasi.
5. Implementasikan API submit, results, summary, export beserta pengujian otorisasi.
6. Sambungkan formulir native dan dashboard admin/guru.
7. Uji submit ganda, payload invalid, akses lintas kelas, akses tanpa sesi, ekspor, serta audit.
8. Aktifkan penerimaan asesmen hanya setelah seluruh pemeriksaan lolos.

## Gerbang sebelum produksi

Penerimaan asesmen tetap ditutup sampai:
- schema aktual telah dibaca dan dicocokkan;
- sesi siswa dan guru tervalidasi;
- RLS/API authorization diuji dengan kasus positif dan negatif;
- migrasi dan backup siap;
- CI dan smoke test lolos.

## Catatan pemeriksaan terakhir

Pada pemeriksaan terakhir, Supabase `list_tables`, `list_migrations`, dan query baca mengalami timeout. Karena itu belum ada perubahan database, belum ada data asesmen yang diterima, dan belum ada klaim dashboard hasil siap produksi.
