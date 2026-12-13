# PINTUKU — Integration Engine Blueprint

Tanggal: 6 Desember 2026  
Basis audit: `main` commit `808037fd39498b4305d5223c227d33860750d344`

## 1. Tujuan

Membangun lapisan integrasi yang memungkinkan modul Kesiswaan, Akademik, SARPRASIN, Tata Usaha, dan HUMAS bertukar data serta menjalankan alur lintas-modul secara aman, terukur, dan dapat diaudit.

Integration Engine bukan pengganti backend masing-masing modul. Engine bertindak sebagai **orchestrator dan adapter layer**. Setiap modul tetap menjadi pemilik data, autentikasi, aturan bisnis, dan keputusan transaksi pada domainnya.

## 2. Temuan kondisi saat ini

| Modul | Identitas / autentikasi saat ini | Sumber data / pemilik domain |
|---|---|---|
| Kesiswaan | Token sesi HMAC dan role Kesiswaan | Google Sheets dan handler API Kesiswaan |
| Akademik | Token sesi HMAC admin dan otorisasi handler | Google Sheets dan handler API Akademik |
| SARPRASIN | Akun spreadsheet; token sesi HMAC | Firebase Authentication/Firestore sesuai layanan yang sudah berjalan; Google Sheets untuk akun |
| Tata Usaha | Supabase Auth; role pada schema `tu` | Supabase PostgreSQL schema `tu` |
| HUMAS | Supabase Auth; role pada schema `humas` | Supabase PostgreSQL schema `humas` |

Catatan arsitektur:
- HUMAS dan TU memakai project Supabase yang sama, tetapi domain dan tabel otorisasinya terpisah.
- Dokumen TU Foundation menyatakan tabel `tu.identity_links`, `tu.integration_sources`, dan `tu.integration_sync_logs` sudah menjadi fondasi. Sumber awal Akademik, Kesiswaan, dan SARPRASIN dirancang disabled sampai kontrak autentikasi dan otorisasi diverifikasi.
- `tu.identity_links` memetakan subject eksternal ke Supabase Auth UUID melalui verifikasi eksplisit. Tidak boleh melakukan auto-link berdasarkan nama atau email.
- HUMAS dan TU tidak perlu dipaksa masuk ke identity-link eksternal jika permintaan sudah tervalidasi sebagai user Supabase pada project yang sama; otorisasi bisnis masing-masing schema tetap wajib diperiksa.

## 3. Prinsip desain yang tidak boleh dilanggar

1. **Domain ownership:** data induk tetap ditulis oleh modul pemiliknya.
2. **Federated identity:** identitas lintas modul hanya diakui setelah verifikasi eksplisit.
3. **Least privilege:** hak akses dihitung per operasi, target data, dan konteks; role dari satu modul tidak otomatis memberi hak di modul lain.
4. **Deny by default:** sumber belum aktif, identitas belum terverifikasi, token invalid, atau otorisasi tidak lengkap berarti akses ditolak.
5. **Read first:** tahap awal integrasi lintas modul bersifat read-only dan dibatasi pada field yang memang dibutuhkan.
6. **No distributed transaction assumption:** tidak ada klaim transaksi atomik lintas Google Sheets, Firestore, dan PostgreSQL.
7. **Auditable:** setiap operasi integrasi memiliki correlation ID, actor, source, operation, outcome, waktu, dan referensi record.
8. **No secrets in browser or repository:** kredensial provider hanya di environment server-side.
9. **Preserve module contracts:** endpoint dan sesi lama tetap kompatibel selama masa transisi.
10. **No silent data overwrite:** sinkronisasi harus memiliki aturan konflik, revision/version, dan riwayat perubahan.

## 4. Target logical architecture

```text
PINTUKU Shell / Module UI
          |
          v
Integration API Gateway (Vercel Serverless)
          |
          +-- Identity Resolver
          |      +-- Verified TU identity links
          |      +-- Supabase Auth validation for HUMAS/TU
          |      +-- Module-specific session validation adapters
          |
          +-- Policy / Authorization Engine
          |      +-- actor identity
          |      +-- source role
          |      +-- target domain permission
          |      +-- purpose and data scope
          |
          +-- Module Adapters
          |      +-- Kesiswaan API / Sheets
          |      +-- Akademik API / Sheets
          |      +-- SARPRASIN API / Firestore
          |      +-- TU API / PostgreSQL
          |      +-- HUMAS API / PostgreSQL
          |
          +-- Integration Audit / Sync Registry
                 +-- correlation ID
                 +-- bounded result metadata
                 +-- status and safe error code
```

Gateway tidak boleh meneruskan token pengguna ke sumber lain secara membabi buta. Setiap adapter harus memvalidasi kredensial sesuai kontrak sumber dan hanya meminta data minimum yang diperlukan.

## 5. Canonical integration envelope

Setiap adapter menggunakan envelope internal dengan bentuk konseptual berikut:

- `request_id`: UUID unik untuk satu permintaan.
- `correlation_id`: UUID untuk menghubungkan beberapa langkah dalam satu alur.
- `source`: kode sumber yang di-allowlist.
- `operation`: operasi yang di-allowlist.
- `actor`: identitas hasil validasi server, bukan input tepercaya dari browser.
- `scope`: filter dan batas data yang sudah diotorisasi.
- `pagination`: page/cursor dan limit maksimum.
- `occurred_at`: waktu ISO-8601.
- `result`: data minimum atau status operasi.
- `error`: kode aman tanpa token, secret, stack trace, atau payload sensitif.

Envelope ini adalah kontrak internal, bukan format untuk mengirim kredensial atau data siswa secara massal.

## 6. Identitas dan hak akses lintas modul

### 6.1 Identitas kanonis

- Gunakan UUID Supabase Auth sebagai principal kanonis hanya untuk akun yang memang telah tervalidasi pada project Supabase yang sama.
- Untuk akun Akademik, Kesiswaan, dan SARPRASIN yang berasal dari sistem autentikasi berbeda, gunakan identity link yang diverifikasi oleh petugas berwenang.
- External subject harus berupa identifier stabil yang ditetapkan sumber (misalnya ID akun internal), bukan nama tampilan.
- Perubahan username, email, atau nama tidak boleh otomatis memindahkan kepemilikan identity link.
- Satu external subject tidak boleh tertaut ke dua principal aktif.
- Pencabutan identity link harus segera menutup akses lintas modul pada permintaan berikutnya.

### 6.2 Authorization matrix

Hak akses harus dievaluasi sebagai kombinasi:

`principal + source + operation + resource scope + business context`

Contoh:
- Wali kelas hanya dapat meminta data siswa pada kelas yang memang ditugaskan oleh sumber Kesiswaan.
- Petugas SARPRASIN hanya dapat mengakses ruang yang menjadi lingkup tugasnya.
- Petugas HUMAS tidak memperoleh hak untuk mengubah data Akademik hanya karena memiliki akun portal.
- System operator hanya memperoleh hak teknis yang secara eksplisit diberikan; tidak memperoleh hak persetujuan bisnis.
- Kepala sekolah dapat melihat ringkasan eksekutif sesuai kebijakan sumber, tetapi tidak otomatis memperoleh seluruh data mentah.

Role label yang dikirim browser tidak pernah menjadi bukti otorisasi. Setiap adapter tetap menjalankan pemeriksaan otoritatif pada sumbernya.

## 7. Strategi integrasi per tahap

### Stage 0 — Audit dan kontrak (sedang dikerjakan)

- Petakan API, skema, sumber autentikasi, role, dan data yang boleh dibagikan.
- Cocokkan migration files dengan keadaan database Supabase aktual.
- Tetapkan canonical envelope, error contract, correlation ID, timeout, pagination, dan logging.
- Tidak mengaktifkan sumber baru dan tidak melakukan write lintas modul.

### Stage 1 — Identity and registry foundation

- Audit langsung tabel `tu.identity_links`, `tu.integration_sources`, dan `tu.integration_sync_logs`.
- Verifikasi constraint, RLS, grants, indexes, dan status sumber aktual.
- Tetapkan workflow verifikasi/pencabutan identity link.
- Tambahkan HUMAS sebagai sumber identity eksternal hanya jika secara teknis diperlukan; jangan menggandakan identitas Supabase yang sudah sama.
- Semua source tetap disabled sampai security tests lulus.

### Stage 2 — Read-only adapters

Urutan implementasi:
1. Kesiswaan
2. Akademik
3. SARPRASIN
4. Tata Usaha
5. HUMAS

Setiap adapter harus:
- Memiliki allowlist endpoint dan field.
- Memvalidasi actor dan scope pada server.
- Memiliki timeout, pagination, batas ukuran response, dan safe error mapping.
- Menggunakan cache hanya untuk data publik/non-sensitif dengan TTL eksplisit.
- Menulis metadata audit, bukan salinan payload sensitif.
- Memiliki contract test dan negative authorization test.

### Stage 3 — Cross-module read models

- Bangun ringkasan lintas modul dari adapter yang sudah lolos Stage 2.
- Data turunan harus menyimpan sumber, waktu pembaruan, dan status freshness.
- Jangan menyalin seluruh database modul ke satu tabel pusat.
- Tampilkan status stale/unavailable secara eksplisit; jangan menganggap kegagalan sumber sebagai nilai nol.

### Stage 4 — Cross-module workflows and writes

- Setiap perubahan tetap dieksekusi oleh command API milik domain sumber.
- Gunakan transactional RPC di dalam satu database bila satu domain Supabase; gunakan transaksi/commit batch sesuai kemampuan Firestore; gunakan mekanisme aman milik Google Sheets untuk domain terkait.
- Untuk alur yang melintasi lebih dari satu sumber, gunakan pola saga/outbox dengan idempotency key, checkpoint, retry terkontrol, dan compensating action.
- Jangan menjanjikan atomic commit lintas provider.
- Audit event harus tercatat bersama perubahan domain jika sumber mendukung transaksi atomik.
- Tidak ada hard delete untuk histori aset, transaksi, dan audit yang harus dipertahankan.

### Stage 5 — Notifications and operational monitoring

- Gunakan event/outbox yang sudah committed sebagai pemicu notifikasi.
- Notifikasi tidak boleh memuat NIS/NISN, nomor telepon, dokumen rahasia, atau data sensitif yang tidak diperlukan.
- Tambahkan correlation ID, status delivery, retry policy, dan dead-letter handling.
- Tidak menggunakan polling agresif; utamakan refresh saat navigasi, aksi, atau interval yang memang dibutuhkan.

## 8. Transaksi lintas modul

Tidak ada satu transaksi database yang dapat menjamin atomicity antara Google Sheets, Firestore, dan PostgreSQL. Karena itu:

1. Validasi izin dan prasyarat semua langkah sebelum memulai.
2. Buat satu correlation ID dan idempotency key untuk perintah bisnis.
3. Jalankan command pada domain pemilik data.
4. Simpan hasil setiap langkah sebagai checkpoint.
5. Jika langkah berikutnya gagal, tandai workflow sebagai `partial_failed` dan jalankan kompensasi yang sudah didefinisikan; jangan menghapus histori.
6. Sediakan rekonsiliasi manual untuk kasus yang tidak dapat dikompensasi otomatis.
7. Tampilkan status akhir yang jujur: `succeeded`, `pending`, `partial_failed`, atau `failed`.

## 9. Security, performance, and privacy gates

- Token dan secret tidak boleh dicatat pada log.
- Data privat menggunakan `Cache-Control: no-store`.
- Batasi payload, concurrency, pagination, timeout, dan rate.
- Gunakan explicit field selection; hindari `select=*`.
- Jangan melakukan N+1 request untuk dashboard; gunakan aggregate read endpoint yang terukur.
- Jangan melakukan role caching sebagai otoritas keamanan.
- Uji IDOR/BOLA, role escalation, stale identity link, revoked user, replay, duplicate submit, dan cross-tenant/unit scope.
- Terapkan RLS dan revoke grants yang sesuai pada schema Supabase; service credential tetap server-side.
- Tidak ada migrasi Production otomatis dari deployment Vercel.

## 10. Implementation sequence and release gates

| Gate | Deliverable | Syarat lulus |
|---|---|---|
| G0 | Architecture and source inventory | API, auth, role, data owner, secrets, and dependency map reviewed |
| G1 | Identity/registry foundation | Live schema verified; mapping flow tested; default deny proven |
| G2 | Read-only adapters | Contract tests and negative access tests pass per module |
| G3 | Cross-module read models | Freshness, provenance, privacy, and failure states tested |
| G4 | Workflow engine | Idempotency, retry, checkpoint, compensation, and audit tests pass |
| G5 | Release | Preview smoke tests, security review, backup/rollback plan, explicit production gate |

Production database migrations, source activation, and live cross-module writes are separate release actions. A passing code build alone does not authorize them.

## 11. Known blockers / validation required

- Direct Supabase schema inspection was attempted for the connected project, but the database connection timed out. The project metadata reports `ACTIVE_HEALTHY`, but this does not prove that the live schema, grants, or migration state match the repository.
- The actual production values of `tu.integration_sources` and verified identity links have not been read.
- Current Google Sheets, Firestore, and Supabase environment variables are not exposed to this audit and must not be requested in chat.
- The current module-specific authentication contracts are intentionally different. No central SSO claim should be made until a separately designed migration and session strategy is implemented.

## 12. Current change boundary

This blueprint is documentation-only. It does not:
- change UI, API runtime, authentication, RBAC, data schemas, environment variables, or provider configuration;
- activate any integration source;
- read or write production student, asset, partner, visitor, or staff records;
- apply Supabase migrations or trigger production deployment changes.

The next implementation PR must be scoped to one stage and must include its contract tests, negative authorization tests, and rollback plan.


## 13. Stage 1 implementation — identity resolver foundation

Added in `src/shared/integration/identity-resolver.js`:
- External module identities (Akademik, Kesiswaan, SARPRASIN) resolve only through an exact, server-loaded `tu.identity_links` row whose status is `verified`, with valid Supabase Auth UUID, verifier UUID, and verification timestamp.
- Source must be explicitly enabled in the server-loaded `tu.integration_sources` registry.
- Missing, pending, revoked, duplicate, malformed, or disabled mappings fail closed.
- No matching by email, display name, or browser-provided role is permitted.
- HUMAS and TU use their already validated Supabase Auth user UUID directly because they share the same Supabase project; their own domain authorization checks remain mandatory.

Tests in `src/shared/integration/identity-resolver.test.js` cover valid mappings and negative cases.

**Important boundary:** this is a pure, dependency-injected resolver and is not yet connected to a live database or route. The calling API must authenticate the source token, load the registry/link server-side, and perform source-specific authorization before constructing an integration actor. No identity source is activated by this change.


## 14. Stage 2 — Kesiswaan read adapter policy

Added `src/shared/integration/kesiswaan-read-adapter.js` as a pure policy adapter. A follow-up source-code parity audit corrected the allowlist to match the actual Kesiswaan handlers:
- Only HTTP GET plans are accepted; verified Supabase principal, verified identity link, and exact active Kesiswaan username match remain mandatory.
- `dashboard` maps to the public aggregate dashboard and contains no student names.
- `ringkasan` is restricted to `komisi`; the source handler uses its default `verifyAdmin()` requirement and returns student identifiers/names and case follow-up details.
- `eksekutif` is restricted to `eksekutif`; the source handler explicitly verifies that role.
- `walikelas` allows `walikelas`, `komisi`, and `kesiswaan`; wali kelas is restricted to assigned classes, while Komisi/Kesiswaan retain the source handler's all-class scope.
- `stats` is deliberately excluded: the existing Kesiswaan `stats` endpoint is a visitor/page-view counter, not a Kesiswaan business KPI read API.
- The adapter does not invoke source handlers, issue module tokens, or write records. Runtime wiring remains deferred until the live identity registry and source credentials can be verified.

Tests cover policy parity, sensitive-role restrictions, executive restrictions, class scoping, method restrictions, identity mismatch, and inactive accounts. This remains a policy helper only, not a live API adapter.


## 15. Kesiswaan source identity lookup — integration prerequisite

The Kesiswaan dispatcher is exposed through `/api/kesiswaan?op=...`. Its source handlers retain their own HMAC-session authorization. The integration gateway must not forward a Supabase bearer token to those handlers or treat a browser-supplied role as proof of Kesiswaan authorization.

Added server-side helpers in `src/kesiswaan/api/admin-auth.js`:

- `loadIntegrationAccount(username)` reads the active `Pengguna` tab only through the existing Google service-account path, then resolves the exact username.
- It returns only `username`, normalized `roles`, and normalized `classes`; password, display name, and session token are never returned.
- Duplicate/ambiguous matches, missing accounts, and unavailable sheet accounts fail closed. The configured fallback administrator is eligible only when both `ADMIN_SESSION_SECRET` and `ADMIN_PASSWORD` are configured.
- `resolveIntegrationAccount` is a pure helper tested for exact matching, inactive/missing accounts, ambiguity, role/class normalization, fallback-admin uniqueness, and secret-field exclusion.

This helper is **not** a login mechanism, HTTP endpoint, Supabase authenticator, or identity-link verifier. The future gateway must still:
1. Validate the caller's Supabase access token server-side against the same project.
2. Load the exact verified identity-link and enabled-source records from the registry.
3. Resolve the mapped Kesiswaan username with `loadIntegrationAccount`.
4. Apply the operation policy using source-authoritative roles/classes and the requested resource scope.
5. Return only the allowlisted fields; private responses use `Cache-Control: no-store`.

The public `dashboard` operation remains a separate public aggregate source handler (no student names). Sensitive `ringkasan`, executive `eksekutif`, and class-scoped `walikelas` handlers retain their existing source authorization rules. The helper does not activate any source or make these routes available through the integration gateway.

**Release gate:** runtime wiring remains blocked until the Supabase registry schema/RLS/grants are inspected and the database connection is available. Project metadata currently reports `ACTIVE_HEALTHY`, but the table-inspection request still times out; this is not evidence that the registry is ready.

## 16. Stage 2 — Akademik public read policy

Source-code audit of the current Akademik dispatcher and handlers found materially different access contracts:

- `announcements` is intentionally public and returns only rows marked `Aktif=Y`. It is the only operation admitted by the initial Akademik integration read policy.
- `nilai`, `kenaikan`, and `kelulusan` perform student lookups using student identifiers and return student-specific data. They are excluded from cross-module reads until a verified student/guardian/teacher scope and source-side authorization contract exist.
- `absensi-rekap` and `absensi-students` return identifiable student/attendance data and require the existing Akademik HMAC admin session. The current single-admin credential is not a per-person federated identity and must not be mapped to arbitrary Supabase principals.
- `absensi` is a write operation and is excluded from read adapters.
- `stats` is a visitor counter, not an academic business KPI.
- `kelas-summary` returns student names/identifiers and assessment data; `kelas-list` is not admitted by the initial policy pending a defined purpose and scope.

Added `src/shared/integration/akademik-read-adapter.js` as a pure policy helper. It accepts only GET `announcements` requests from a server-authenticated Supabase principal, and allowlists `judul`, `isi`, `tanggal`, and `prioritas`. It does not fetch source data, create tokens, or expose an HTTP route. Contract tests reject student, attendance, write, and visitor-stat operations.

**Release gate:** no private Akademik data may be exposed through the gateway until the source identity model is upgraded beyond the shared HMAC administrator credential, per-operation scopes are specified, and negative authorization tests pass. The public announcement policy remains a helper only; runtime wiring is deferred with the Supabase registry blocker.

## 17. Stage 3 — SARPRASIN public aggregate read policy

Source audit of `src/server/api/sarpras-data.js` confirms that `GET /api/sarpras-data?op=public-summary` is deliberately public and reads only the published `publicSummary/latest` document. The publisher writes aggregate counts and health indicators; it does not intentionally publish personal data, asset values, serial numbers, or transaction detail.

Added `src/shared/integration/sarpras-read-adapter.js` as a pure gateway policy and sanitizer:
- Only GET `public-summary` is admitted for a server-validated Supabase principal.
- Output is allowlisted to aggregate counts, health index, open maintenance count, and publication timestamp.
- Firestore metadata and unexpected fields (including identifiers, asset values, and user data) are stripped.
- Invalid, negative, malformed, or out-of-range values fail closed.
- Private operations (`assets`, `rooms`, `summary`, `reports`, `history`) and all writes are excluded.

The existing SARPRASIN HMAC session and role checks remain the source application's authorization boundary. This adapter does not translate a Supabase identity into a SARPRASIN account, does not mint a SARPRASIN token, does not call Firestore, and is not a runtime route. The existing public endpoint itself remains public as designed; any gateway projection must still sanitize its response with this helper.

**Release gate:** no private asset, room, maintenance, or audit data is exposed cross-module until an explicit verified identity mapping and role/scope bridge is available. Firestore production credentials and data remain untouched.

## 18. Stage 4 — TU active unit directory read policy

The TU core API authenticates the caller with Supabase Auth, loads active `tu.user_roles` server-side, and admits only explicit TU business roles to the workspace. `GET /api/tu?op=units` returns active organizational units; `context` additionally returns the caller's role assignments and is therefore not admitted as a cross-module operation.

Added `src/shared/integration/tu-read-adapter.js` as a pure policy and projection helper:
- Only GET `units` is allowed.
- The gateway must independently validate the Supabase principal and resolve active source roles from the private TU role registry.
- Only `principal`, `head_tu`, `fo_coordinator`, `fo_receptionist`, `unit_officer`, and `tu_operator` qualify. Teacher, homeroom teacher, and system operator alone are rejected, matching the source workspace admission rule.
- Unit output is projected to the six directory fields; unexpected internal fields are discarded.
- Visits, notifications, context, auth, writes, and all other operations remain excluded.

The helper does not call Supabase or expose an endpoint. TU's spreadsheet-backed legacy login remains separate and is not accepted as a federated identity. The live role registry, schema exposure, grants, and RLS still require database verification before runtime gateway wiring.

## 19. Stage 5 — HUMAS dashboard aggregate read policy

The HUMAS API validates Supabase Auth identity and loads active `humas.user_roles` server-side before protected operations. Its `GET dashboard` operation requires one of `staff_humas`, `vice_principal_humas`, or `principal`, then calls the database `dashboard_summary()` RPC. The migration defines six aggregate counters only; partner, agreement, alumni, permit, protocol, contact, and workflow detail endpoints are not admitted.

Added `src/shared/integration/humas-read-adapter.js`:
- Only GET `dashboard` is allowed for a validated Supabase UUID and an active HUMAS read role.
- The output is projected to six documented aggregate integer fields.
- Unexpected data, partner contact details, raw agreements, and other fields are discarded.
- Malformed, negative, fractional, or incomplete aggregate results fail closed.
- All other HUMAS operations and writes are excluded.

The adapter is a pure policy/sanitizer, not a route and not a database client. Runtime wiring remains blocked until the Supabase HUMAS schema, migration state, grants, RLS, and active role registry can be verified. HUMAS source migrations remain source files only; no production DDL or data changes are performed here.


## 20. Stage 2 — private HTTP boundary adapter

Merged in PR #64:
- `src/shared/integration/http-handler.js` provides a framework-neutral Node/Vercel HTTP adapter around the existing Gateway.
- Accepts POST requests with `application/json` only; rejects other methods and content types before Gateway execution.
- Enforces a configurable payload cap (default 16 KiB; allowed configuration 1 KiB–1 MiB), validates JSON object bodies, and returns normalized errors without leaking exception details.
- Applies `Cache-Control: private, no-store, max-age=0`, `Pragma: no-cache`, `Expires: 0`, JSON content type, `nosniff`, `no-referrer`, and `Vary: Authorization, Cookie` on every response.
- Passes only platform request metadata separately from the browser body to the Gateway. Browser-supplied role/scope remains rejected by Gateway contracts.
- Dedicated Node 24 tests cover method/content type, malformed and absent bodies, body-size limits, safe errors, response headers, and dependency validation.

**Important boundary:** this is an injectable HTTP adapter only. PR #64 did not add an `api/` route, production dependency composition, source handler, credential, or source activation. The platform must supply a parsed body. A production route remains blocked until trusted authentication/context readers, verified source registries, real source handlers, distributed rate limiting, durable audit, and all production release gates are independently verified.


## 21. Stage 2 — private HTTP runtime composition

Merged in PR #66 (`8e65a04974b82531ad1eb2eeb1def78d2403e068`):
- `src/shared/integration/http-runtime.js` composes the existing fail-closed Integration Runtime with the private HTTP boundary handler.
- `createIntegrationHttpRuntime(dependencies, httpOptions)` returns the composed Gateway, Portal Read Model, source execution registry, and HTTP handler as a frozen runtime object.
- The factory remains dependency-injected: it does not read environment variables, register an `api/` route, or execute source handlers during construction.
- Tests verify the injected request path, private no-store headers, missing-dependency failure, and absence of source execution during construction.
- Dedicated Node 24 CI and the existing integration/security workflows passed before merge.

**Important boundary:** composition is now available to a future server-side route, but it is not a production route or a complete production runtime. Trusted auth/context readers, verified source registries, real source handlers, atomic shared-store rate limiting, durable audit, and production environment prerequisites remain unimplemented or unverified. No source is activated and no Supabase production state is changed.

## 22. Stage 2 — distributed rate-limit policy contract

Merged in PR #69 (`45fc77bac58ca622fafd8e479510e14debf8450c`):
- Restricts rate-limit source/operation pairs to the current Gateway read allowlist: Kesiswaan (`dashboard`, `ringkasan`, `eksekutif`, `walikelas`), TU (`units`), and HUMAS (`dashboard`).
- Requires a trusted key resolver to return a one-way opaque digest; raw IP/session identifiers and short values are rejected.
- Validates configured policy sources, exact policy fields, and bounded integer limits/windows at limiter construction time.
- Fails closed on resolver/store errors and malformed shared-store responses; retry-after is clamped to the configured window.
- Full Integration Security Foundation suite passed after the constructor-time policy validation fix.

**Important boundary:** the limiter is still an injected contract. The shared `consume()` implementation must provide an atomic fixed-window increment/check, and the key resolver must derive the digest from trusted platform metadata. No Redis/Supabase shared store, production key derivation, route, credential, environment variable, database schema, or source activation was added by PR #69.
