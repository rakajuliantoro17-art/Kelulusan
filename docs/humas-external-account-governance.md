# HUMAS External Account Governance — Integration Contract

Status: **review workflow and Liquid Glass reviewer UI merged to main**  
Backend PR: [#60](https://github.com/rakajuliantoro17-art/Kelulusan/pull/60) · `57c8c64`  
UI PR: [#61](https://github.com/rakajuliantoro17-art/Kelulusan/pull/61) · `9fc7756`  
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
- Reviewer UI now reuses the existing HUMAS Auth session, calls the dedicated server API, and never submits reviewer identity or role from the browser.
- The admin workspace uses the shared PINTUKU theme preference and Liquid Glass surfaces in Light and Dark modes.
- The UI does not grant authority: the database RPC remains the source of truth for reviewer roles and decision eligibility.
- No production API activation is claimed until the hosted schema and deployment configuration are verified.

## Verification and production boundary

- Backend PR #60 is merged. PostgreSQL migration, transactional tests, RLS/privilege tests, API tests, and Project Check passed in GitHub Actions.
- Reviewer UI PR #61 is merged; Project Check, HUMAS PostgreSQL Integration, and Vercel deployment passed after merge.
- The migration is still source-only; it has not been applied to hosted Supabase.
- Before production reviewer actions can succeed, verify schema exposure, RLS, grants, role assignments, and RPC privileges against a development Supabase project.
- Obtain explicit approval before any hosted database migration, role provisioning, or public account activation.
