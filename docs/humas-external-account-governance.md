# HUMAS External Account Governance — Integration Contract

Status: **review workflow implemented on feature branch; awaiting CI and isolated PostgreSQL verification**  
Branch: `feat/humas-external-account-review-governance`  
Production database changes: **none**  
Production activation: **none**

## Scope

This increment adds a separately authorized review queue and approve/reject workflow for external account profiles. It does not activate public signup or assign internal roles.

## Repository placement

- Base profile migration: `src/humas/supabase/migrations/202611030010_humas_external_accounts.sql`
- Review governance migration: `src/humas/supabase/migrations/202611030011_humas_external_account_review.sql`
- API handler: `src/server/api/humas-account.js`
- Vercel entrypoint: `api/humas-account.js`
- API tests: `src/humas/tests/humas-external-account.test.js`, `src/humas/tests/humas-external-account-review.test.js`
- PostgreSQL integration/security tests: `src/humas/tests/humas-local-integration.sql`, `src/humas/tests/humas-local-security.sql`

## Security contract

- Supabase Auth `/auth/v1/user` validates the bearer token; reviewer UID is derived only from the authenticated response.
- Review queue and decision RPCs independently verify an active `humas.user_roles` assignment for `staff_humas`, `vice_principal_humas`, or `principal`.
- Inactive/revoked roles and `system_operator` do not authorize review.
- Reviewers cannot review their own profile.
- Only `pending_review` profiles can transition; row locking makes the decision and audit event transactional.
- The database records an append-only decision event with reviewer UID, role, decision, note, and timestamp.
- Public profile upsert continues to ignore access status and review metadata.
- RPCs and tables are restricted to `service_role`; browser roles receive no direct access.
- The API never accepts a client-supplied reviewer ID, role, or reviewed-by field.

## Deliberate exclusions

- No automatic role provisioning or synchronization.
- No migration is applied to hosted Supabase; no secret or environment variable is changed.
- No public OAuth/signup activation is enabled.
- No HUMAS reviewer UI is activated in this increment. The previously requested Liquid Glass Dark/Light treatment remains the UI direction for the later HUMAS UI stage.
- No production API activation is claimed until the hosted schema and deployment configuration are verified.

## Required verification before production

1. GitHub Actions PostgreSQL integration applies the migration in an isolated database.
2. API tests verify reviewer identity binding, malformed input rejection, and authorization error handling.
3. PostgreSQL tests verify role checks, self-review denial, pending-only decisions, audit insertion, and append-only behavior.
4. Verify schema exposure, RLS, grants, role assignments, and RPC privileges against a development Supabase project.
5. Obtain explicit approval before any hosted database migration or production activation.
