"use strict";

const READ_POLICIES = Object.freeze({
  stats: Object.freeze({ roles: ["komisi", "kesiswaan", "eksekutif"], scope: "aggregate" }),
  ringkasan: Object.freeze({ roles: ["komisi", "kesiswaan", "eksekutif"], scope: "aggregate" }),
  eksekutif: Object.freeze({ roles: ["komisi", "eksekutif"], scope: "executive_summary" }),
  walikelas: Object.freeze({ roles: ["komisi", "walikelas"], scope: "assigned_classes" }),
  dashboard: Object.freeze({ roles: ["komisi", "kesiswaan"], scope: "kesiswaan_workspace" })
});

function adapterError(code, status = 403) {
  return Object.assign(new Error(code), { code, status });
}

function normalizeRoles(value) {
  if (!Array.isArray(value)) throw adapterError("source_roles_unavailable", 503);
  const allowed = new Set(["komisi", "kesiswaan", "eksekutif", "walikelas"]);
  return [...new Set(value.map(role => String(role || "").trim().toLowerCase()).filter(role => allowed.has(role)))];
}

/**
 * Build a read-only execution plan after the caller has:
 * 1) authenticated the Supabase principal,
 * 2) resolved the exact verified Kesiswaan identity link,
 * 3) loaded the active Kesiswaan account from the module's source of truth.
 *
 * This module does not fetch data, sign tokens, or mutate source records.
 */
function createKesiswaanReadPlan(input = {}) {
  if (String(input.method || "").toUpperCase() !== "GET") {
    throw adapterError("read_only_method_required", 405);
  }
  if (!input.identity || input.identity.sourceSystem !== "kesiswaan" ||
      input.identity.authProvider !== "supabase" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.identity.subject || "") ||
      !input.identity.linkId) {
    throw adapterError("verified_kesiswaan_identity_required", 401);
  }

  const account = input.sourceAccount;
  if (!account || account.aktif !== true || typeof account.username !== "string" ||
      account.username.trim() !== input.externalSubject) {
    throw adapterError("kesiswaan_account_unavailable", 403);
  }

  const operation = String(input.operation || "").trim().toLowerCase();
  const policy = READ_POLICIES[operation];
  if (!policy) throw adapterError("read_operation_not_allowed", 400);

  const roles = normalizeRoles(input.roles);
  if (!roles.some(role => policy.roles.includes(role))) throw adapterError("kesiswaan_operation_forbidden", 403);

  const kelas = Array.isArray(account.kelas)
    ? [...new Set(account.kelas.map(value => String(value || "").trim()).filter(Boolean))]
    : [];

  if (policy.scope === "assigned_classes" && !kelas.length && !roles.includes("komisi")) {
    throw adapterError("class_scope_missing", 403);
  }

  return Object.freeze({
    source: "kesiswaan",
    operation,
    method: "GET",
    actor: Object.freeze({
      subject: input.identity.subject.toLowerCase(),
      authProvider: "supabase"
    }),
    sourceSubject: account.username,
    roles: Object.freeze(roles),
    scope: Object.freeze({
      type: policy.scope,
      classes: policy.scope === "assigned_classes" ? Object.freeze(kelas) : Object.freeze([])
    }),
    readOnly: true
  });
}

module.exports = { READ_POLICIES, createKesiswaanReadPlan };
