# PINTUKU Integration Security Foundation — Work Items 1–3

This increment adds testable server-side building blocks. It does **not** connect production databases, create HTTP routes, provision secrets, or enable a module.

## 1. Kesiswaan sanitization

`kesiswaan-read-sanitizer.js` implements an operation-specific projection for:
- `dashboard`: public aggregate only; strips source mode and unlisted fields.
- `eksekutif`: KPI and trend aggregates only.
- `ringkasan`: Komisi-only case follow-up and data-quality projection, preserving the source's existing role boundary.
- `walikelas`: assigned-class recommendations, retaining the student identifiers/names required by the existing homeroom experience.

Every nested object is rebuilt from explicit fields. Unknown fields are discarded. Malformed required fields fail closed with `kesiswaan_projection_invalid`. The sanitizer does not replace Kesiswaan's HMAC session and class authorization; those must be enforced by the source API.

## 2. Trusted authorization-context loader

`authorization-context.js` composes injected trusted-store readers:
- `loadSourceConfig(source)` must return `{ enabled: true }` only for an enabled integration source.
- `loadIdentityLinks({ source, userId })` reads rows from the trusted identity registry filtered by authenticated user ID.
- `loadKesiswaanAccount({ externalSubject })` calls the existing server-side Kesiswaan identity helper and returns only `username, roles, classes`.
- `loadTuRoles({ userId })` and `loadHumasRoles({ userId })` read their distinct role registries and return `user_id` with every role row.

Role rows must match the authenticated user ID, explicitly have `is_active === true` and `revoked_at === null`. This ownership check is repeated in the authorization loader as defense in depth, even though each reader must also filter by user ID. TU permits only its six business roles; HUMAS permits only its three read roles. Generic teacher, homeroom, alumni, and system-operator roles are not promoted. Kesiswaan requires exactly one verified link, a valid verifier/timestamp integrity check, and an active matching source account. No browser-provided identity, role, or class data is accepted.

The data readers are intentionally injected because the live Supabase schema, grants, and connectivity remain unverified. The loader is not wired to production credentials.

## 3. Persistent audit and distributed rate limiting

- `audit-writer.js` accepts a server-side durable insert adapter and writes only the fixed privacy-safe audit field set from `contract.js`. Actor IDs, request payloads, tokens, student data, and provider errors are rejected.
- `rate-limiter.js` requires an atomic shared-store `consume` adapter and a trusted `keyForRequest` function. It has no process-memory fallback. The gateway runs rate limiting before authentication and returns 429 with a bounded retry hint. Store/key failures fail closed with 503.

The deployment adapter must derive the client key from trusted hosting metadata (not arbitrary forwarded headers) and implement atomic fixed-window increments/expiry in a shared store. The audit adapter must persist records durably and be tested for retention/access controls before activation.

## Integration contract

`createIntegrationRuntime` now requires `rateLimit` in addition to the existing authenticator, authorization-context loader, handlers, sanitizers, audit writer, and portal read resolver. This is a deliberate breaking requirement for any future runtime caller: a gateway cannot be composed without rate limiting.

## Not included / release blockers

- No live Supabase queries, migrations, DDL, RLS/grants, or environment/secret changes.
- No real Redis/Upstash adapter or audit table writer is registered.
- No production endpoint or Vercel route is added.
- No live Kesiswaan HMAC bridge is enabled.
- No source is marked enabled by this change.

Before activation, verify the live TU/HUMAS schema and role tables, implement the concrete shared-store rate limiter and durable audit adapter, wire only server-side credential readers, and pass preview smoke tests with representative accounts for each allowed and denied role/scope.
