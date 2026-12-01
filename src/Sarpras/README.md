# Sarprasin 2.0

Aplikasi manajemen sarana dan prasarana sekolah untuk inventaris, kondisi aset, ruangan, bangunan, pengadaan, pemeliharaan, laporan, serta Kartu Inventaris Ruangan.

## Fitur aplikasi

- Login Firebase dan pembatasan peran untuk admin, staf, Waka Sarpras, arsiparis, serta operator/pengguna ruang.
- Aset dan master data dengan impor awal, impor spreadsheet, KIR cetak/PDF, label QR untuk aset, dan katalog publik berbasis agregat.
- QR aset dipindai dari portal pengguna dan hanya membuka pembaruan kondisi jika aset cocok dengan ID, kode, dan ruangan yang ditugaskan.
- Pelaporan kondisi dan kerusakan dari pengguna ruang, dengan pemisahan hak akses per ruangan.
- Pengarsipan data yang dapat dipulihkan dan mencatat aktivitas; penghapusan permanen ditolak oleh Firestore Rules.
- Laporan inventaris, ruang, pemeliharaan, dan pengadaan dalam CSV/cetak-PDF.
- Backup lokal JSON dibatasi hingga 50.000 dokumen dan 50 MB agar dapat dipulihkan dari browser. Ekspor 10 koleksi tidak atomik; ambil backup saat perubahan data dihentikan. Restore menimpa dokumen yang ID-nya sama. Dokumen yang tidak ada di arsip tetap dipertahankan dan log lama tidak ditimpa; proses beberapa batch tidak atomik.
- Backup cloud manual dan terjadwal menelusuri koleksi secara bertahap, sehingga bukan snapshot atomik lintas Firestore; ambil saat perubahan data dihentikan. Arsip disimpan terkompresi di Firebase Storage. Cloud Functions tidak membagikan public download URL; kebijakan IAM bucket GCS harus tetap menolak akses allUsers dan allAuthenticatedUsers. Admin dapat melihat daftar arsip dan memulihkan snapshot yang tervalidasi; dokumen ber-ID sama ditimpa, data lain dipertahankan, dan log lama tidak ditimpa. Profil serta role pengguna ikut dipulihkan dan dapat mengubah hak akses akun. Restore dibatch, tidak atomik, dan memerlukan pencadangan saat ini terlebih dahulu. Backup cloud menyimpan arsip setiap hari pukul 02.00 WIB dan menghapus file yang berumur lebih dari 30 hari.

## Teknologi

- HTML, CSS, JavaScript ES modules, Vite
- Firebase Authentication, Cloud Firestore, dan Firebase Storage
- Vercel untuk preview dan hosting

## Pengembangan

Jalankan perintah dari root repository:

```sh
npm install
npm run build
```

Aplikasi legacy Sarprasin dibangun ke rute `/sarprasin`. Pengaturan Firebase disediakan lewat konfigurasi environment yang didokumentasikan di `src/Sarpras/config/firebase.config.js`.

## Status integrasi eksternal

Google Apps Script/Spreadsheet memiliki service dan template workflow di repositori, tetapi sinkronisasi otomatis belum aktif pada aplikasi. Menu Apps Script lama menyatakan sinkronisasi/migrasi/restore belum tersedia sampai endpoint dan otorisasi Firebase dikonfigurasi; menu tidak lagi menampilkan sukses palsu. Fitur itu membutuhkan URL Apps Script `VITE_GAS_URL`, validasi/otorisasi endpoint, serta konfigurasi secret dan eksekusi environment sebelum boleh dinyatakan siap operasional. CSV dan JSON tersedia untuk pertukaran data manual.

Backup cloud manual memakai callable `createSarprasBackup`, hanya menerima admin aktif, dan menyimpan arsip pada `sarprasin/backups/`; Firebase Storage Rules menolak akses aplikasi langsung ke jalur ini, dan akses GCS juga bergantung pada kebijakan IAM bucket. Function `scheduledSarprasBackup` berjalan setiap hari pukul 02.00 WIB dan menghapus file yang berumur lebih dari 30 hari. Keduanya memerlukan Cloud Functions, Cloud Scheduler, dan default Firebase Storage bucket yang telah dikonfigurasi. Scheduler dapat menimbulkan biaya sesuai paket Firebase/Google Cloud. Pemulihan cloud tersedia untuk arsip skema 1 dan 2 yang dapat diurai dan dibatasi hingga 100.000 dokumen/256 MB. Pembuatan backup cloud juga berhenti jika ukuran hasil terurai melampaui batas restore. Uji pemulihan JSON lokal, unduh arsip cloud, dan proses pemulihan non-produksi sebelum mengandalkan backup untuk pemulihan bencana. Backup lokal JSON bukan backup terjadwal dan ekspor koleksi tidak atomik lintas koleksi; gunakan dalam jendela pemeliharaan.

Pemindaian QR memerlukan izin kamera pada perangkat pengguna.
