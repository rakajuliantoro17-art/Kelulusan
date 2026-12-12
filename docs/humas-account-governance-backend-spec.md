# HUMAS Account Governance — Backend Integration Specification

Status: **IMPLEMENTATION ON FEATURE BRANCH / NOT PRODUCTION-READY**  
Target branch: `feature/humas-public-signup`  
Production database changes: **none**  
Production deployment: **none**

## 1. Purpose

Connect the HUMAS external account flow without allowing public users to grant themselves access or alter review decisions.

Confirmed product decisions:
- Preserve the existing Supabase Auth UID as the stable account identity.
- Staff role source of truth remains the Google Spreadsheet; `humas.user_roles` is a synchronized mirror.
- Dedicated reviewer role proposal: `admin_humas`; it is not yet provisioned or enabled.
- Profile completeness and email verification are not approval.
- New public accounts begin in `access_status = pending_review`.
- Existing/legacy accounts require manual review; no automatic approval.
- Decision history must be append-only before admin review is enabled.

## 2. Current implementation on this branch

Migration `202611020011_humas_external_accounts.sql` defines `humas.external_profiles` with two separate state dimensions:
- `profile_status`: profile completeness only; currently `complete`.
- `access_status`: access decision; defaults to `pending_review`, with `approved` and `rejected` reserved for a future admin-review workflow.

The public `external_profile_upsert` RPC:
- Creates new profiles with `access_status = pending_review`.
- Updates profile fields on conflict but does not assign or modify `access_status`, `reviewed_at`, or `reviewed_by`.
- Does not accept user roles or reviewer metadata from the browser.
- Is executable only by `service_role`; the API validates the caller's Supabase Auth token and derives the target UID from that token.

The current public account API only supports a user's own profile read/upsert. It does **not** implement admin queue, admin detail, approval/rejection endpoints, or an append-only review-event ledger. The account admin UI must remain preview-only until those contracts are implemented and verified.

## 3. Authorization model required before admin review

1. Browser sends the Supabase access token to the server API.
2. Server validates the token against Supabase Auth `/auth/v1/user`; never trust a client-supplied UID or role.
3. Server resolves the caller's active HUMAS reviewer membership using server-only credentials.
4. Only the explicitly provisioned active reviewer role may read account-review queues/details and submit decisions.
5. Decision operations validate target UID, allowed transition, and a non-empty reason.
6. Database operations independently verify the actor's active reviewer membership. Possession of a service-role key is not proof of actor permission.
7. Review-event insert and profile access-state update occur atomically.
8. No direct browser write access to role assignments, review state, or audit events.

Never expose the Supabase secret/service-role key to the browser. Do not use user-editable `user_metadata` for authorization.

## 4. Required review ledger before admin activation

Create `humas.external_profile_review_events` as append-only:
- event ID and target `user_id`
- `actor_id` (authorized HUMAS reviewer UID)
- decision (`approved | rejected`)
- mandatory non-empty reason
- previous and new access status
- event timestamp and bounded request correlation metadata

The application role must not update or delete review events. Corrections must be represented by a new event. Database transaction must atomically append the event and update `external_profiles.access_status`, `reviewed_at`, `reviewed_by`, and review reason.

## 5. Public API contract currently implemented

- `GET /api/humas-account?op=config`: exposes only Supabase URL and publishable key.
- `GET /api/humas-account?op=profile`: validates bearer token and returns only the caller's own profile.
- `POST /api/humas-account?op=profile`: validates the bearer token, allowlists profile fields, and binds writes to the authenticated UID.

Privileged fields such as `access_status`, `reviewed_by`, `reviewed_at`, role codes, and audit actor fields are not accepted from the browser.

## 6. Legacy-account treatment

- Never infer approval from `profile_status = complete`.
- Never infer approval from email verification.
- Existing records require a controlled backfill to `pending_review`, followed by manual review.
- Preserve the original Supabase UID.
- Keep an auditable backfill record; do not silently overwrite prior account/profile data.
- Do not bulk-approve legacy users.

## 7. Verification required before production

- Confirm schema exposure, table grants, RLS, and service-role access.
- Verify `anon` and ordinary `authenticated` users cannot read/write profiles or review data directly.
- Verify the server API binds all reads/writes to the validated Auth UID.
- Verify profile upsert cannot change access status or reviewer metadata.
- Verify ordinary HUMAS roles cannot access review endpoints.
- Verify inactive/revoked reviewers are denied.
- Verify missing/blank reason is rejected.
- Verify profile update and review event are atomic.
- Verify duplicate/replayed review requests cannot create conflicting decisions.
- Run Supabase Security Advisor after schema implementation.
- Test all cases in a development database before any production migration.

## 8. Explicitly out of scope

- No schema migration has been executed against Supabase.
- No Auth user has been created, invited, or modified.
- No account has been approved or rejected.
- No spreadsheet contents have been read or synchronized.
- No service credentials or passwords are included.
- No production deployment has been performed.

## 9. Next implementation sequence

1. Validate the migration against an isolated development database.
2. Confirm current schema exposure, grants, and RLS behavior.
3. Implement the append-only review ledger and reviewer authorization contract.
4. Add admin API operations with server-derived actor identity.
5. Connect the admin UI only after backend authorization tests pass.
6. Conduct security review before requesting production migration/deployment approval.
