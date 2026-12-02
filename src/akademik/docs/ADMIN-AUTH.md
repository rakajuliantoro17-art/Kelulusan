# Login Admin (gerbang halaman Absensi)

Sistem login melindungi halaman staf/admin:

- `pages/absensi-admin.html` (cetak kartu QR)
- `pages/absensi-scan.html` (kios scan kamera)
- `pages/absensi-rekap.html` (rekap kehadiran)

## Konfigurasi wajib

Login dan endpoint privat **menolak akses** sampai environment Vercel berisi:

| Variabel | Wajib | Keterangan |
|---|---:|---|
| `ADMIN_USERNAME` | Tidak | Nama akun, default `admin`. |
| `ADMIN_PASSWORD` | Ya | Kata sandi admin, simpan sebagai secret deployment. |
| `ADMIN_SESSION_SECRET` | Ya | Nilai acak minimal 32 karakter, terpisah dari password. |

Buat secret baru dengan generator acak tepercaya, atur pada environment Production/Preview yang diperlukan, lalu redeploy. Jangan gunakan nilai dari source code atau riwayat Git. Secret penandatangan lama pernah tertanam di repository; rotasi `ADMIN_SESSION_SECRET` dan `ADMIN_PASSWORD` sebelum memakai endpoint admin. Rotasi secret mencabut token lama.

Tanpa password dan secret yang valid, `POST /api/admin-auth` mengembalikan 503. Endpoint absensi dan rekap juga menolak akses dengan 503; tidak ada mode tanpa autentikasi.

## Cara kerja

1. Server memeriksa username dan password.
2. Jika cocok, server membalas token HMAC-SHA256 yang berlaku 8 jam.
3. Browser menyimpan token dalam `sessionStorage` yang hilang saat tab ditutup.
4. Setiap permintaan ke endpoint absensi membawa header `Authorization: Bearer <token>`.
5. Endpoint memeriksa tanda tangan token dan kedaluwarsanya sebelum membaca atau menulis data.

Endpoint yang memakai verifikasi: `api/absensi.js`, `api/absensi-rekap.js`, `api/absensi-students.js`, dan `api/kelas-digital-rekap.js`.

## Percobaan password salah

`api/admin-auth.js` membatasi lima percobaan gagal per alamat IP dalam sepuluh menit. Jika `UPSTASH_REDIS_REST_URL` dan `UPSTASH_REDIS_REST_TOKEN` terisi, batas tersimpan di Upstash lintas instance serverless. Tanpa keduanya, batas hanya berlaku di memori instance dan dapat ter-reset saat Vercel membuat instance baru. Untuk perlindungan konsisten, konfigurasi Upstash.
