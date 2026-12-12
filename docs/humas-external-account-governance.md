# HUMAS External Account Governance — Integration Contract

Status: **feature branch / awaiting CI and isolated PostgreSQL verification**  
Branch: `feat/humas-external-account-governance`  
Production database changes: **none**  
Production deployment: **none**

## Scope

This increment ports the external-account profile onboarding backend into the active repository layout. It does not add reviewer queue endpoints or activate public signup.

## Repository placement

- Migration: `src/humas/supabase/migrations/202611030010_humas_external_accounts.sql`
- API handler: `src/server/api/humas-account.js`
- Vercel entrypoint: `api/humas-account.js`
- Tests: `src/humas/tests/humas-external-account.test.js`

The migration follows the current HUMAS migration sequence after `202611030009` and is picked up by the existing PostgreSQL integration workflow glob.

## Security contract

- Supabase Auth `/auth/v1/user` validates the bearer token; the target UID is always derived from that response.
- Profile reads filter by the authenticated UID.
- Profile writes accept only allowlisted profile fields. Client-supplied UID, role, access status, reviewer identity, and review timestamps are ignored.
- Internal roles cannot be selected as external account types.
- Database RLS is enabled; browser roles receive no table privileges. The profile RPC is executable only by `service_role`.
- New profiles begin at `access_status = pending_review`.
- Conflict updates modify profile fields only; they do not alter `access_status`, `reviewed_at`, or `reviewed_by`.
- Email verification and profile completeness do not imply access approval.

## Deliberate exclusions

- No admin review API, reviewer UI, or decision ledger is exposed in this increment.
- No role is automatically assigned or synchronized.
- No existing Auth users or profile records are backfilled or modified.
- No migration is applied to the hosted Supabase project; no secret or environment variable is changed.
- Public OAuth/signup activation is not enabled by this PR.

## Required verification before production

1. GitHub Actions PostgreSQL integration applies the migration in an isolated database.
2. API tests verify UID binding, field allowlisting, authentication failures, and pending-state preservation.
3. Verify schema exposure, RLS, grants, and service-role RPC behavior against a development Supabase project.
4. Implement a separately authorized reviewer workflow with append-only decisions before enabling approval/rejection.
5. Obtain explicit approval before any production migration or activation.
