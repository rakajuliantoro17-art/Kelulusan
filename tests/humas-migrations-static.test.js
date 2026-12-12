"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const migration = (name) => fs.readFileSync(path.join(root, "supabase/migrations", name), "utf8");
const files = [
  "202611020001_humas_partnership_foundation.sql",
  "202611020002_humas_rbac_foundation.sql",
  "202611020003_humas_partner_management.sql",
  "202611020004_humas_agreement_drafts.sql",
  "202611020005_humas_security_hardening.sql",
  "202611020006_humas_operator_role_separation.sql",
  "202611020007_humas_operational_workflow.sql",
  "202611020008_humas_proposals_sponsorship.sql",
  "202611020009_humas_alumni_tracer_study.sql",
  "202611020010_humas_alumni_public_intake.sql",
  "202611020011_humas_external_accounts.sql"
];

test("HUMAS migrations exist in dependency order", () => {
  for (const file of files) assert.ok(fs.existsSync(path.join(root, "supabase/migrations", file)), file);
  assert.deepEqual([...files].sort(), files);
});

test("foundation defines core HUMAS entities and enables RLS", () => {
  const sql = migration(files[0]);
  for (const table of ["partners", "agreements", "agreement_documents", "agreement_approvals", "agreement_workflow_events"]) {
    assert.match(sql, new RegExp("create table if not exists humas\\." + table));
    assert.match(sql, new RegExp("alter table humas\\." + table + " enable row level security"));
  }
});

test("RBAC mapping is server-managed and RLS enabled", () => {
  const sql = migration(files[1]);
  assert.match(sql, /create table if not exists humas\.user_roles/);
  assert.match(sql, /alter table humas\.user_roles enable row level security/);
  assert.match(sql, /revoke all on table humas\.user_roles from public, anon, authenticated/);
});

test("partner writes use transactional RPCs and append-only audit table", () => {
  const sql = migration(files[2]);
  for (const fn of ["partner_create", "partner_update", "partner_set_status"]) assert.match(sql, new RegExp("create or replace function humas\\." + fn));
  assert.match(sql, /create table if not exists humas\.partner_events/);
  assert.match(sql, /grant select, insert on table humas\.partner_events to service_role/);
});

test("agreement draft RPC creates draft only", () => {
  const sql = migration(files[3]);
  assert.match(sql, /create or replace function humas\.agreement_create_draft/);
  assert.match(sql, /'draft_created'/);
  assert.match(sql, /'draft',p_actor_id,p_actor_id/);
});

test("audit actor guard validates active staff role", () => {
  const sql = migration(files[4]);
  assert.match(sql, /create or replace function humas\.enforce_humas_audit_actor/);
  assert.match(sql, /ur\.role_code = 'staff_humas'/);
  assert.match(sql, /ur\.is_active = true/);
  assert.match(sql, /ur\.revoked_at is null/);
  assert.match(sql, /when \(new\.event_type = 'draft_created'\)/);
});

test("partner RPC role checks explicitly reject NULL labels", () => {
  const sql = migration(files[2]);
  assert.equal((sql.match(/p_actor_role is distinct from 'staff_humas'/g) || []).length, 3);
  assert.doesNotMatch(sql, /p_actor_role <> 'staff_humas'/);
});

test("technical operator role is exclusive from business roles", () => {
  const sql = migration(files[5]);
  assert.match(sql, /enforce_operator_role_separation/);
  assert.match(sql, /system_operator_must_be_exclusive/);
  assert.match(sql, /business_role_conflicts_with_system_operator/);
  assert.match(sql, /pg_advisory_xact_lock/);
});

test("no migration grants HUMAS table privileges to browser roles", () => {
  const all = files.map(migration).join("\n");
  assert.doesNotMatch(all, /grant[\s\S]{0,160}\bto\s+(anon|authenticated)\b/i);
});

test("operational workflow enforces role-specific transitions and separation of duties", () => {
  const sql = migration(files[6]);
  assert.match(sql, /create or replace function humas\.agreement_transition/);
  assert.match(sql, /create or replace function humas\.agreement_update_draft/);
  assert.match(sql, /create or replace function humas\.dashboard_summary/);
  assert.match(sql, /separation_of_duties_required/);
  assert.match(sql, /p_actor_role is distinct from v_required_role/);
  assert.match(sql, /case when v_decision='pending' then null/);
  assert.match(sql, /revoke all on function humas\.agreement_transition/);
  assert.match(sql, /grant execute on function humas\.agreement_transition.*to service_role/);
  assert.match(sql, /create trigger agreement_approvals_append_only/);
  assert.match(sql, /approval_records_are_append_only/);
});

test("proposal and sponsorship foundation uses transactional RPCs and immutable audit", () => {
  const sql = migration(files[7]);
  for (const table of ["proposals","proposal_supports","proposal_events"]) {
    assert.ok(sql.includes("create table if not exists humas." + table));
    assert.ok(sql.includes("alter table humas." + table + " enable row level security"));
  }
  for (const fn of ["proposal_create","proposal_update","proposal_set_status","proposal_support_create","proposal_support_update","proposal_summary"]) {
    assert.ok(sql.includes("create or replace function humas." + fn));
  }
  assert.match(sql, /proposal_events_append_only/);
  assert.match(sql, /active_staff_humas_role_required/);
  assert.match(sql, /revoke all on table humas\.proposals, humas\.proposal_supports, humas\.proposal_events from public, anon, authenticated/);
});

test("alumni CRM keeps private profiles and consent-gated append-only contact history",()=>{
 const sql=migration(files[8]);
 for(const table of ["alumni_profiles","alumni_contact_logs"]){
  assert.match(sql,new RegExp("create table if not exists humas\\."+table));
  assert.match(sql,new RegExp("alter table humas\\."+table+" enable row level security"));
 }
 for(const fn of ["alumni_profile_create","alumni_profile_update","alumni_contact_log_create","alumni_summary"])assert.match(sql,new RegExp("create or replace function humas\\."+fn));
 assert.match(sql,/consent_fundraising/);
 assert.match(sql,/alumni_contact_consent_required/);
 assert.match(sql,/alumni_contact_logs_append_only/);
});

test("public alumni intake stores pending submissions and gates review through staff RPC",()=>{
 const sql=migration(files[9]);
 for(const table of ["alumni_intake_submissions","alumni_intake_rate_limits"])assert.match(sql,new RegExp("create table if not exists humas\\."+table));
 for(const fn of ["alumni_intake_submit","alumni_intake_review"])assert.match(sql,new RegExp("create or replace function humas\\."+fn));
 assert.match(sql,/consent_data_processing/);
 assert.match(sql,/rate_limited/);
 assert.match(sql,/duplicate_possible/);
 assert.match(sql,/grant execute on function humas\.alumni_intake_submit.*alumni_intake_review.*to service_role/s);
});

test("external self-service profiles separate completeness from approval",()=>{
 const sql=migration(files[10]);
 assert.match(sql,/create table if not exists humas\.external_profiles/);
 assert.match(sql,/alter table humas\.external_profiles enable row level security/);
 assert.match(sql,/account_type in\('alumni','partner','committee','public'\)/);
 assert.match(sql,/profile_status text not null default 'complete'/);
 assert.match(sql,/access_status text not null default 'pending_review'/);
 assert.match(sql,/access_status in\('pending_review','approved','rejected'\)/);
 assert.match(sql,/external_profile_upsert/);
 assert.match(sql,/on conflict\(user_id\) do update set[\s\S]*profile_status='complete',updated_at=now\(\)/);
 assert.doesNotMatch(sql,/access_status\s*=|reviewed_at\s*=|reviewed_by\s*=/i);
 assert.match(sql,/revoke all on function humas\.external_profile_upsert.*from public,anon,authenticated/);
 assert.match(sql,/grant execute on function humas\.external_profile_upsert.*to service_role/);
 assert.doesNotMatch(sql,/insert into humas\.user_roles|update humas\.user_roles/i);
});

test("external account UI and API routes are included in the static build",()=>{
 const page=fs.readFileSync(path.join(root,"src/pintuku/dashboard/humas-account.html"),"utf8");
 const js=fs.readFileSync(path.join(root,"src/pintuku/assets/js/humas-account.js"),"utf8");
 const build=fs.readFileSync(path.join(root,"src/tools/build.js"),"utf8");
 const routes=fs.readFileSync(path.join(root,"vercel.json"),"utf8");
 assert.match(page,/id="googleBtn"/);
 assert.match(page,/id="profileForm"/);
 assert.match(js,/grant_type=pkce/);
 assert.match(js,/pintuku_external_access/);
 assert.match(js,/access_status/);
 assert.match(build,/humas-account\.html/);
 assert.match(routes,/\/humas\/akun/);
 assert.match(routes,/\/api\/humas-account/);
});
