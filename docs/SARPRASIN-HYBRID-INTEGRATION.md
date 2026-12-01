# SARPRASIN Hybrid Integration — PINTUKU

## Delivery flow\n\nThe implementation is delivered as a stacked change: UI baseline in PR #13, then data/RBAC/transactions in PR #14. PR #14 targets the UI branch and does not merge directly into production.\n\n## Architecture

- **Cloud Firestore** is the operational source of truth for master assets, locations, purchases, maintenance, reports, movements, and audit history.
- **Google Sheets** remains the import source and downstream copy/reporting surface. Firestore transactions must not depend on Sheets being online.
- Browser code calls the PINTUKU server API only. The Google service-account credential is never sent to the browser.
- The existing HMAC session remains the application session boundary. Every data operation re-verifies the signature and authorizes the role server-side.

## Collections

| Collection | Purpose | Write policy |
|---|---|---|
| `assets` | Current asset register; supports `trackingMode=unit` or `group` | Admin/Staff/Arsiparis through API |
| `rooms` | Master room/location directory | Admin/Staff/Arsiparis (master-data phase) |
| `purchases` | Procurement and acquisition records | Admin/Staff/Arsiparis |
| `maintenance` | Inspection, damage, and repair tickets | Assigned users create; Admin/Staff/Arsiparis update |
| `assetMovements` | Immutable movement records | Admin/Staff/Arsiparis |
| `assetEvents` | Append-only entity event history | Server only |
| `auditLogs` | Append-only actor/action/reason trail | Server only |
| `syncOutbox` | Durable queue for Google Sheets copy/reporting | Server only |
| `syncRuns` | Future sync execution and retry history | Server only |
| `migrationBatches` | Manifest of additive legacy Google Sheets imports | Server only |
| `legacyActivity` | Imported historical activity from `Log_Aktivitas` | Server only |
| `importBatches` | Future XLSX/CSV import manifest | Server only |
| `idempotency` | Prevent duplicate transaction commits | Server only |
| `publicSummary` | Sanitized aggregate for public dashboard | Admin/Wakasek publish; public read |

The legacy `Aset`, `Ruangan`, and `Log_Aktivitas` tabs can be imported through a dry-run-first migration endpoint. Existing Firestore documents and matching asset/room codes are skipped; no legacy row is silently overwritten or deleted. The `Pengguna` tab remains the login and room-assignment source until account administration is migrated.

## Role matrix

| Role code | Admin/Staff | Executive | Guru/Siswa | Public |
|---|---|---|---|---|
| `admin_sarpras` | Full operational access | Read + publish aggregate | Read | — |
| `staff_sarpras` | Asset, procurement, movement, maintenance operations | — | — | — |
| `arsiparis` | Inventory and archive operations | — | — | — |
| `wakasek_sarpras` | — | Read + publish aggregate | — | — |
| `principal` | — | Read only | — | — |
| `operator`, `teacher`, `homeroom_teacher`, `student` | — | — | Read assigned rooms/assets; submit own maintenance report | — |
| unauthenticated | — | — | — | Read `publicSummary/latest` only |

Room-based users receive their assigned room codes from the optional `Ruangan` column in the private Google Sheets `Pengguna` tab. Values may be separated by commas, semicolons, or pipes. If no rooms are assigned, the API fails closed and returns no room-scoped assets.

## Transaction invariants

1. No hard-delete endpoint is exposed.
2. Every accepted transaction writes the current record and its event/audit/outbox records in one Firestore commit.
3. Every mutating client request must carry an `Idempotency-Key`.
4. Updates require the current `revision` and Firestore `updateTime`; stale writes are rejected.
5. A partial move of a grouped asset decrements the source quantity and creates a linked destination record in the same atomic commit. Source quantity + moved quantity is conserved.
6. Per-unit assets cannot be moved as fractional quantities.
7. A maintenance report submitted by a room-scoped user must reference an assigned room; if it references an asset, the asset must belong to that room.
8. Public output contains aggregate figures only. It must not expose personal data, serial numbers, per-item values, or internal documents.

## API surface (initial)

- `GET /api/sarpras-data?op=assets`
- `GET /api/sarpras-data?op=rooms`
- `GET /api/sarpras-data?op=summary`
- `GET /api/sarpras-data?op=reports`
- `GET /api/sarpras-data?op=history`
- `GET /api/sarpras-data?op=public-summary` (public aggregate only)
- `POST /api/sarpras-data` actions: `createRoom`, `createAsset`, `updateAsset`, `moveAsset`, `createPurchase`, `createMaintenance`, `updateMaintenance`, `publishSummary`
- `POST /api/sarpras-sync` drains pending outbox rows into the append-only `Firestore_Events` reporting tab.
- `POST /api/sarpras-migrate` supports a dry-run by default and requires explicit `{ confirm: true }` for additive import from the existing `Aset`, `Ruangan`, and `Log_Aktivitas` tabs. Existing Firestore records are skipped; no records are overwritten or deleted.

## Deployment prerequisites

For the integration preview branch, configure:

- `FIREBASE_PROJECT_ID_SARPRAS=smansasoo-sarprasin`
- `GOOGLE_SERVICE_ACCOUNT_EMAIL`
- `GOOGLE_SERVICE_ACCOUNT_KEY`
- `SARPRAS_SESSION_SECRET`

The service account must be granted the minimum Firestore IAM role needed for document read/write (Cloud Datastore User / equivalent) and Editor access to the SARPRAS spreadsheet for the downstream sync tab. The service-account email and private key are currently configured for Production only in Vercel; branch-scoped Preview credentials must be supplied before live Firestore and Sheets-write calls can pass. Do not copy the production credential into every Preview deployment.

## Remaining implementation gates

- Reconcile/import the current spreadsheet master data into `rooms` and `assets` without overwriting prior data.
- Add the durable Google Sheets outbox worker and sync-run retry/monitoring.
- Finish import mapping for the actual BOS/BPOPP workbook formats; imports must be additive and produce a batch manifest.
- Add room-assignment management and student account mapping/verification.
- Replace legacy plaintext password compatibility and in-memory login throttling.
- Add automated tests for RBAC, idempotency, revision conflicts, partial movement conservation, and public-data minimization.
- Run end-to-end tests against the Firebase project before production cutover.
