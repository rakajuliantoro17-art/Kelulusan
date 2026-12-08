# PINTUKU — Source Runtime Integration Readiness Audit

Tanggal audit: 7 Desember 2026  
Basis: source tree `main` setelah PR #50. Audit ini membaca kontrak kode dan migration files di repository; bukan bukti keadaan database atau deployment produksi.

## Executive result

**Runtime integration is not ready for activation.** The five module read policies exist, but the execution layer still has no registered live handlers, no production gateway route, and no verified server-side authorization-context loader. The following source contracts must be respected before implementing handlers.

## Source-by-source inventory

| Module | Existing source API | Actual authentication / authorization | Allowed read in current gateway design | Runtime readiness |
|---|---|---|---|---|
| Akademik | `GET /api/akademik?op=announcements` | Handler reads Google Sheets `ANNOUNCEMENTS`; it does not authenticate the caller. Rows are returned only when `Aktif=Y`. | `announcements` only; fields `judul, isi, tanggal, prioritas`. | Source read exists. Gateway identity mode needs a decision because this is a public source endpoint. |
| Kesiswaan | `/api/kesiswaan?op=...` | Existing source handlers retain their HMAC session and role/class checks. Identity bridge must use exact verified mapping and active source account/roles/classes. | `dashboard`, `ringkasan`, `eksekutif`, `walikelas` under source policy. | Not ready; trusted identity-link and account resolution must be connected server-side. |
| SARPRASIN | `GET /api/sarpras-data?op=public-summary` | This operation is intentionally public and reads `publicSummary/latest` from Firestore. Private operations use HMAC session and source role checks. | `public-summary` only; aggregate allowlist. | Source read exists. Gateway identity mode needs a decision because the published aggregate is public. |
| TU | `GET /api/tu?op=units` | Server validates Supabase access token through `/auth/v1/user`, loads active `tu.user_roles`, and reads active `tu.units` with server-only credentials. | `units` only; six directory fields. | Closest to runtime integration, but live schema, grants, exposed-schema setting, and role assignments remain unverified. |
| HUMAS | `GET /api/humas?op=dashboard` | Server validates Supabase access token and active `humas.user_roles`; dashboard is returned by `dashboard_summary()`. | `dashboard` only; six aggregate counters. | Source read exists; live migration state, RPC privileges, RLS/grants, and role assignments remain unverified. |

## Critical contract findings

### 1. Public-source identity mode is not represented explicitly

The current Gateway calls `authenticate(request)` for every source and the external identity resolver requires a verified source identity link for Akademik, Kesiswaan, and SARPRASIN.

However:
- Akademik `announcements` is a public Google Sheets read filtered by `Aktif=Y`; its handler has no user-session requirement.
- SARPRASIN `public-summary` is an unauthenticated read of the published Firestore aggregate.
- These two public operations do not need a per-person source identity link to enforce their existing source-side access model.

Before runtime wiring, choose and test one explicit contract:
1. Keep the gateway authenticated as a PINTUKU portal user, but allow a verified portal principal to read only these public projections without an external source identity link; or
2. Expose these two allowlisted projections as public gateway operations, with strict rate limiting, response-size limits, sanitization, and audit policy appropriate for anonymous traffic.

Do not weaken authentication for Kesiswaan or any private operation as a side effect of this change. The current implementation must not silently infer which option is intended.

### 2. Kesiswaan must preserve source-session authorization

The Gateway must not forward a Supabase bearer token as if it were a Kesiswaan HMAC session. The intended sequence remains:
1. Validate the caller's actual portal/Supabase identity.
2. Load the exact verified `tu.identity_links` row and enabled `tu.integration_sources` row server-side.
3. Resolve the exact active Kesiswaan account from its existing server-side Google Sheets helper.
4. Derive roles and assigned classes from that source account.
5. Enforce operation-specific scope and return only the adapter's allowlisted projection.

No browser-provided username, role, class, or identity-link row may participate in authorization.

### 3. TU and HUMAS share Auth, not business authorization

Both use the same Supabase project, but their role registries remain separate:
- TU reads `tu.user_roles`; only `principal`, `head_tu`, `fo_coordinator`, `fo_receptionist`, `unit_officer`, and `tu_operator` qualify for the unit-directory operation.
- HUMAS reads `humas.user_roles`; only `staff_humas`, `vice_principal_humas`, and `principal` qualify for the dashboard operation.
- `teacher`, `homeroom_teacher`, and `system_operator` must not inherit these business permissions.

The current source APIs use a server-only Supabase secret/service credential to read private role tables. No such credential may enter browser code or logs.

### 4. Data contracts and projections

- Akademik: active announcements only; no student, attendance, grade, or class data.
- Kesiswaan: role- and class-scoped data; sensitive case summaries remain limited to the existing Kesiswaan role policy.
- SARPRASIN: published aggregate only; never expose asset-level records, values, serial numbers, usernames, event history, or Firestore metadata.
- TU: active organizational unit directory only; no visits, notifications, role assignments, or contact data.
- HUMAS: six aggregate counters only; no partners, agreements, alumni, permit details, contact information, or protocol records.

## Database verification status

The repository contains migration definitions for `tu.identity_links`, `tu.integration_sources`, `tu.integration_sync_logs`, `tu.user_roles`, and the HUMAS role/dashboard foundation. These files describe intended schema; they do not prove the live project has applied the same migrations.

A previous read-only Supabase schema inspection timed out. Project metadata status alone does not establish live database connectivity or prove:
- migration parity,
- schema exposure for server-side PostgREST profiles `tu` and `humas`,
- RLS enablement and effective policies,
- service-role grants,
- `dashboard_summary()` execute privileges,
- current enabled-source flags and verified identity links,
- active user-role assignments.

Do not enable a source or deploy a live handler until these facts can be read and validated. No database writes, DDL, grants, RLS changes, or secrets changes are part of this audit.

## Missing runtime components

The following are still required:
1. A server-side `loadAuthorizationContext` implementation that reads source flags, identity links, source accounts, and roles from trusted stores.
2. One explicit source handler per enabled source in `createSourceExecutionAdapter`; no live provider handlers are registered by the current registry.
3. A source-to-handler bridge that invokes only the documented GET operation and maps provider errors safely.
4. Mandatory per-source sanitizers and a persistent privacy-safe audit writer.
5. A serverless Gateway route with strict request parsing, authentication, rate limiting, and `Cache-Control: no-store` for private data.
6. A Portal Read Model route whose server-side resolver derives permitted reads; the browser must not choose source permissions.
7. Preview smoke tests against non-production credentials and representative test accounts for each role/scope.

## Recommended activation sequence

1. Resolve the public-source identity contract for Akademik announcements and SARPRASIN public summary.
2. Verify live Supabase metadata and read-only API access for TU and HUMAS; test their role boundaries separately.
3. Complete the Kesiswaan verified identity-link and class-scope bridge.
4. Add one runtime handler at a time, with positive and negative tests, rate/timeout limits, sanitization, audit, and freshness metadata.
5. Enable each source only after its own release gate passes. Keep all other sources disabled.

## Release boundary

This audit is documentation-only. It does not change application routes, runtime handlers, module UI, environment variables, provider credentials, database schema, RLS/grants, production records, or source enablement. No production deployment or cross-module data transfer is performed.


## Architecture decision — public projections stay direct

Decision recorded: **Option A**. Akademik `announcements` and SARPRASIN `public-summary` remain on their existing public source endpoints and are excluded from the authenticated Integration Gateway and Portal Read Model.

Rationale:
- Both source operations are intentionally public and already have narrow, source-owned projections.
- Requiring external per-person identity links for these public reads would create a false authorization dependency.
- Adding anonymous traffic to the authenticated gateway would require a separate public aggregation boundary, including anonymous rate limits, response-size controls, and abuse monitoring.
- Keeping the paths separate avoids changing Kesiswaan's verified identity-link requirements or TU/HUMAS role enforcement.

Implementation boundary:
- The authenticated Gateway and Portal Read Model accept only private, authenticated module reads: Kesiswaan, TU, and HUMAS.
- The permission registry continues to document Akademik and SARPRASIN's public projection policies as `public_direct_source`; this does not make them Gateway operations.
- Existing public source routes are not modified by this change.
- This is a routing boundary decision, not a claim that either source is connected to the live cross-module runtime.
