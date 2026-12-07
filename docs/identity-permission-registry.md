# PINTUKU Identity & Permission Registry

## Purpose

Provides one read-only catalog of the identity mode, existing role allowlist, and scope label for each registered module read operation. It reuses the role constants and policy definitions from the module-owned adapters instead of maintaining a second, divergent role matrix.

## Registered policies

| Module | Read operation | Identity mode | Role policy | Scope |
| --- | --- | --- | --- | --- |
| Akademik | announcements | Verified portal identity | No additional module role list in this adapter | Published announcements |
| Kesiswaan | dashboard, ringkasan, eksekutif, walikelas | Verified linked identity | Reused from Kesiswaan adapter | Public aggregate, case management, executive summary, class data |
| SARPRASIN | public-summary | Verified portal identity | No additional module role list in this adapter | Published public aggregate |
| TU | units | Same-project Supabase identity | Reused from TU adapter | Active unit directory |
| HUMAS | dashboard | Same-project Supabase identity | Reused from HUMAS adapter | HUMAS dashboard aggregate |

## Enforcement boundary

- Identity verification remains in the existing identity resolver and server-side authentication verifier.
- Role allowlists are imported from the existing source adapters; this registry does not invent generic `guru` or additional role grants.
- `checkPermissionPreconditions` is a coarse preflight only. Each source module remains authoritative for final authorization.
- Class, unit, record-level, and row-level scope are not calculated or widened by this registry.
- Kesiswaan class assignment and broad-access decisions remain in `kesiswaan-read-adapter.js`.
- Gateway sanitization and audit requirements remain mandatory.

## Security properties

- Unknown sources and unregistered operations fail closed.
- Verified identity is required for every operation.
- Role-required policies reject absent or non-allowlisted source roles.
- Policy records and returned preflight results are immutable.
- No browser-supplied role, class, unit, or scope is trusted.
- No database client, API route, secret, migration, RLS/grant change, or production data operation is introduced.

## Important limitation

The registry documents and checks consistency of the current read policies. It does not prove that all five live module APIs, database policies, or user-role assignments are connected or synchronized. Runtime activation remains gated on source API, schema, authentication, RLS/grants, and data-scope verification.
