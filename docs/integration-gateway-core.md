# PINTUKU Integration Gateway Core — Read-only

## Scope

This increment adds a framework-neutral gateway orchestrator. It is not a deployed HTTP endpoint and does not connect directly to Supabase, Firestore, Google Sheets, or module credentials.

## Request contract

The gateway accepts a server-side request envelope containing only:
- `source`: akademik, kesiswaan, sarpras, tu, or humas
- `operation`: a source-specific allowlisted read operation
- optional `pagination`, `requestId`, and `correlationId`

Browser-supplied roles, class scopes, identity claims, filters, payloads, and write commands are rejected.

## Required server-side dependencies

- `authenticate(request)`: verifies the actual module/session token and returns an authenticated principal.
- `loadAuthorizationContext({ source, principal, request })`: reads the source-enabled flag, verified identity mapping (for Akademik/Kesiswaan/SARPRASIN), active source account and authoritative roles from trusted stores.
- `executeRead({ source, operation, plan, identity, authz, context })`: invokes only an existing source read API.
- `sanitizers[source](data)`: mandatory allowlisted response sanitizer for every source.
- `audit(metadata)`: persists privacy-safe audit metadata. The gateway does not return data if mandatory audit persistence fails.

No dependency may trust role, identity, class, or unit claims from the browser.

## Source operation allowlist

| Source | Operation |
|---|---|
| Akademik | announcements |
| Kesiswaan | dashboard, ringkasan, eksekutif, walikelas |
| SARPRASIN | public-summary |
| TU | units |
| HUMAS | dashboard |

All plans are GET/read-only. Mutations, sync, webhook execution, message delivery, and cross-module writes are deliberately unsupported.

## Security behavior

- Authentication and source enablement are checked before planning a read.
- TU and HUMAS require a validated Supabase Auth user UUID.
- Akademik, Kesiswaan, and SARPRASIN require an exact, unique, verified external identity link.
- Source-specific role and scope policies remain authoritative.
- Unknown request fields and unsupported operations are rejected.
- Every source requires a response sanitizer.
- Public errors are normalized; provider messages and identifiers are not returned.
- Audit records omit actor identifiers, raw payloads, and personal data.
- No database writes or schema changes are performed by this module.

## Activation gate

Do not wire this core into a production route until the live schema, RLS, grants, identity registry, and source API verifiers have been inspected and tested. A healthy project status alone does not prove that those controls are correct.
