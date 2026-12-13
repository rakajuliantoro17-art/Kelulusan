# PINTUKU Production Runtime Readiness — HUMAS / TU / Integration Engine

Audit date: 12 December 2026  
Base: `main` at `97a68dc1490896b8d706f8055f134b7ff419fd06`

## Scope and safety boundary

This is a source/deployment configuration audit only. The connected Supabase project is treated as **production**. No database DDL/DML, migration, role assignment, secret retrieval, environment mutation, source activation, or production write was performed.

## Verified observations

- Vercel production deployment for `sookosip.vercel.app` is READY and points to the base commit above.
- The base commit's Vercel status is successful.
- Vercel environment metadata inspection (values not decrypted) returned no variables matching `SUPABASE_*` for the inspected project environment set.
- HUMAS account API source requires server-side Supabase configuration: `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, and either `SUPABASE_SECRET_KEY` or `SUPABASE_SERVICE_ROLE_KEY`.
- Runtime error query for `/api/humas-account` returned no errors in the selected 24-hour window. This is not proof that the endpoint was invoked or healthy.
- Runtime log query for the last 30 minutes returned no matching entries. The 24-hour log query exceeded Hobby-plan retention and failed; absence of logs must not be interpreted as absence of traffic.
- Supabase project metadata previously reported `ACTIVE_HEALTHY`, region `ap-southeast-1`, PostgreSQL 17.6. Direct schema/migration reads timed out, and a separate advisor/health check reported hibernation/unavailable. The discrepancy remains unresolved.
- Repository migrations `202611030010_humas_external_accounts.sql` and `202611030011_humas_external_account_review.sql` are source-controlled. Their presence in Git does not prove they have been applied to the production database.
- PRs #59, #60, and #61 established external account onboarding, reviewer governance, and the Liquid Glass reviewer workspace. Their source changes are merged; hosted database migration and reviewer-role provisioning remain unverified.

## Runtime readiness blockers

| Area | Current evidence | Required gate |
|---|---|---|
| Supabase environment | Required keys not found in inspected Vercel env metadata | Confirm correct Vercel project/team/environment and add approved production values through secure settings; never expose values in Git or chat |
| Supabase schema | Direct read timed out | Obtain a successful read-only schema/migration/RLS/grants/RPC inventory |
| HUMAS reviewer roles | No live role state verified | Confirm authorized reviewer assignments in `humas.user_roles` |
| TU roles | No live role state verified | Confirm authorized TU role assignments in `tu.user_roles` |
| Integration runtime | Core factories exist; no production route composition found | Implement server-side dependencies and route only after all source contracts are verified |
| Rate limiting | Distributed limiter requires injected atomic shared-store adapter | Select and verify a production shared store and trusted key derivation |
| Audit | Persistent audit writer requires injected durable insert | Verify durable append-only storage and failure behavior |
| Portal read model | Pure composition component exists; no production route composition found | Add route only after source handlers, authz, sanitizers, rate limit, and audit pass tests |

## Safe next sequence

1. Reconcile Vercel project/environment scope with the intended production deployment. Do not infer missing values from an incomplete or mismatched environment listing.
2. Restore a reliable **read-only** Supabase inspection path; capture migration history, relevant table definitions, RLS policies, grants, RPC definitions/privileges, and active role rows without exposing personal data.
3. Confirm the HUMAS and TU role registries and source enablement state.
4. Implement and test the server-side runtime adapters against verified schemas and existing source APIs. Do not use placeholder handlers or in-memory rate limiting/audit.
5. Add the private Gateway and Portal Read Model routes with strict request parsing, `Cache-Control: no-store`, bounded payloads/timeouts, and negative authorization tests.
6. Run preview and integration tests. Prepare rollback and backup evidence.
7. Request explicit production approval before any migration, role provisioning, environment change, or source activation.

## Explicit non-claims

- A READY Vercel deployment does not prove HUMAS Supabase connectivity.
- No runtime errors found does not prove that an endpoint has been exercised.
- A green dashboard indicator is not proof of database connectivity.
- A migration file in `main` is not proof of a hosted migration.
- No production integration source is considered enabled by this audit.


## Follow-up after PR #64

- Main includes PR #64's tested private HTTP boundary adapter. The adapter enforces POST/JSON, a bounded request body, normalized errors, and private no-store/security headers.
- The adapter is not mounted under `api/`; no new production endpoint or source has been activated.
- The HTTP-boundary and Gateway security test jobs passed on PR #64. Post-merge integrated-project and Vercel checks are tracked separately; a READY deployment is not evidence of Supabase connectivity.
- The remaining production blockers are unchanged: correct Vercel environment scope and server-side Supabase configuration, a successful read-only production schema/RLS/grants/RPC/role inventory, verified TU/HUMAS role rows, concrete authenticated source handlers, atomic shared-store rate limiting, and durable audit.
- No production database, environment variable, role, secret, or source state was changed.


## Follow-up after PR #66 — HTTP runtime composition

- PR #66 is merged to `main` as `8e65a04974b82531ad1eb2eeb1def78d2403e068`. All 9 reported PR checks completed successfully, including the dedicated HTTP runtime composition workflow and Vercel Preview Comments.
- The new factory composes the existing fail-closed runtime and private HTTP handler and exposes an injectable handler for a future route.
- The factory does not register a route, read production environment variables, configure source handlers, or activate any source. Construction tests confirm no source handler executes as a side effect.
- Production readiness blockers remain: verified production Supabase schema/migrations/RLS/grants/RPC/role inventory; correct server-side environment configuration; trusted per-module auth/context readers; real source adapters; durable audit; and atomic distributed rate limiting.
- No production database, role, secret, environment variable, or source activation was changed by PR #66.

## Follow-up after PR #69 — distributed rate-limit contract

- PR #69 is merged to `main` as `45fc77bac58ca622fafd8e479510e14debf8450c`.
- Its rate limiter validates the source/operation allowlist and all configured policy values at construction, requires opaque trusted key digests, rejects invalid shared-store responses, fails closed, and bounds retry-after.
- This is not a live distributed limiter. An atomic shared-store adapter and trusted HMAC-style key resolver remain unimplemented and must be verified before any production route is mounted.
- Post-merge integrated-project and Vercel deployment checks must be verified independently; merge success alone is not a deployment health signal.
- No production database, environment variable, secret, role assignment, or source activation was changed.


## Follow-up after PR #71 — authorization context projection

- PR #71 is merged to `main` as `5f4d7dc249e2e9faffb1674c10b0ad1b3ea1dec5`.
- The authorization context loader now returns minimized, frozen projections: allowlisted Kesiswaan roles, bounded class scopes, verified identity-link fields only, and active TU/HUMAS role codes owned by the authenticated Supabase subject.
- Regression tests cover foreign/inactive/revoked role rows, unknown Kesiswaan roles, private metadata leakage, malformed class scopes, and missing/ambiguous identity links.
- All 7 PR checks passed before merge. Post-merge Vercel status is successful. The post-merge `Verify Integrated Project` check was still in progress at the time of this update.
- This remains a dependency-injected contract. It does not prove live database readers, production role rows, identity-link contents, or source API connectivity.
- Production blockers remain unchanged: successful read-only Supabase schema/RLS/grants/RPC/role inventory; verified Vercel environment scope and server-side credentials; real source-owned read handlers; atomic shared-store rate limiting with trusted key derivation; durable audit storage; and explicit production release approval.
- No production database, migration, RLS/grant, secret, environment variable, role assignment, route registration, or source activation was changed by PR #71.


## Follow-up after PR #75 and #76 — Upstash REST distributed rate limiter

- PR #75 is merged to main as `69cbdf35d26401e268dffa42dc824a92dc103f39`. It adds a trusted-platform-IP HMAC-SHA256 key resolver and a Redis-compatible atomic Lua fixed-window consumer. The resolver deliberately ignores forwarding headers and fails closed when `request.ip` is unavailable.
- PR #76 is merged to main as `38c540df4f92008e7182c0609bb858a0cefde9a0`. It adds an injected Upstash REST EVAL adapter and a composition factory joining Upstash REST, the atomic Redis consumer, HMAC key derivation, and the existing distributed rate-limit policy.
- Mock tests cover REST command ordering, opaque HMAC keys, allow/deny decisions, invalid scopes, missing trusted IP, malformed responses, and normalized backend failures. PR checks passed, and the production deployment for this commit is READY.
- Vercel environment metadata inspection (without decrypting values) shows `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` entries scoped to Production only. Their actual values and live connectivity were not inspected; metadata presence is not proof that the credentials are populated or valid.
- No dedicated `PINTUKU_RATE_LIMIT_HMAC_SECRET` environment variable was present in the inspected environment metadata. The factory intentionally accepts an injected secret and does not read environment variables. Do not reuse unrelated module secrets.
- The new composition factory is not mounted into `createIntegrationRuntime`, `createIntegrationHttpRuntime`, or a serverless route. No Upstash request was sent from production, and no source is activated by this change.
- Before runtime wiring: configure a dedicated high-entropy HMAC secret through the approved Vercel secret workflow; verify the two Upstash production credentials without exposing them; confirm the deployed platform provides a trustworthy `request.ip`; and run a controlled connectivity test in a non-production environment.
- Production activation remains blocked until all upstream source authentication/authorization, source handlers, sanitizers, durable audit, and the production rate-limit dependencies are independently verified and explicitly approved.
- No production database, schema, migration, RLS/grant, role, environment variable, or source activation was changed by PRs #75 or #76.


## Follow-up — trusted client IP extraction for Vercel

- The HMAC key resolver intentionally accepts only an injected `request.ip` value and does not parse browser-controlled forwarding headers.
- For a future Vercel Web Request route, the supported platform adapter is `ipAddress(request)` from `@vercel/functions`. Vercel documents this helper as returning the request IP, and its implementation reads the `x-real-ip` header documented as the client IP calculated by the Vercel Proxy.
- The future route must call the Vercel helper at the trusted ingress boundary and pass the returned value as internal metadata to the HMAC resolver (for example, an internal `{ ip }` object). Do not pass a client-supplied body field, query parameter, or arbitrary `X-Forwarded-For` value.
- If the helper returns no address, the resolver must continue to fail closed. Do not add an insecure fallback to browser headers or process-local counters.
- This is an implementation requirement only; no route or dependency was added by this documentation update. The deployed app remains without an active PINTUKU integration rate-limit route.
