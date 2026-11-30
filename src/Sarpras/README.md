# Sarprasin 2.0

Aplikasi manajemen sarana dan prasarana sekolah untuk inventaris, kondisi aset, ruangan, bangunan, pengadaan, pemeliharaan, laporan, serta Kartu Inventaris Ruangan.

## Fitur aplikasi

- Login Firebase dan pembatasan peran untuk admin, staf, Waka Sarpras, arsiparis, serta operator/pengguna ruang.
- Aset dan master data dengan impor awal, impor spreadsheet, KIR cetak/PDF, label QR untuk aset, dan katalog publik berbasis agregat.
- QR aset dipindai dari portal pengguna dan hanya membuka pembaruan kondisi jika aset cocok dengan ID, kode, dan ruangan yang ditugaskan.
- Pelaporan kondisi dan kerusakan dari pengguna ruang, dengan pemisahan hak akses per ruangan.
- Pengarsipan data yang dapat dipulihkan dan mencatat aktivitas; penghapusan permanen ditolak oleh Firestore Rules.
- Laporan inventaris, ruang, pemeliharaan, dan pengadaan dalam CSV/cetak-PDF.
- Backup JSON seluruh koleksi kelolaan Sarpras yang hanya dapat diminta admin. File memuat profil pengguna dan log aktivitas, diunduh lokal, dan harus disimpan secara terbatas.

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

Google Apps Script/Spreadsheet memiliki service dan template workflow di repositori, tetapi sinkronisasi otomatis belum aktif pada aplikasi. Menu Apps Script lama menyatakan sinkronisasi/migrasi/restore/backup cloud belum tersedia sampai endpoint dan otorisasi Firebase dikonfigurasi; menu tidak lagi menampilkan sukses palsu. Fitur itu membutuhkan URL Apps Script `VITE_GAS_URL`, validasi/otorisasi endpoint, serta konfigurasi secret dan eksekusi environment sebelum boleh dinyatakan siap operasional. CSV dan JSON tersedia untuk pertukaran data manual.

Backup cloud terjadwal dan pemulihan otomatis belum diaktifkan. Pemindaian QR memerlukan izin kamera pada perangkat pengguna. File JSON lokal bukan backup terjadwal dan ekspor koleksi tidak atomik lintas koleksi; gunakan dalam jendela pemeliharaan. Uji proses pemulihan non-produksi sebelum mengandalkannya untuk pemulihan bencana.
