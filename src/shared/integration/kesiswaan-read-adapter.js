"use strict";

const ALL_ROLES = Object.freeze(["komisi", "kesiswaan", "eksekutif", "walikelas"]);

// These policies mirror the authorization checks in the existing Kesiswaan
// handlers. Keep this allowlist aligned with the source API contract.
const READ_POLICIES = Object.freeze({
  dashboard: Object.freeze({ roles: ALL_ROLES, scope: "public_aggregate" }),
  ringkasan: Object.freeze({ roles: ["komisi"], scope: "sensitive_case_management" }),
  eksekutif: Object.freeze({ roles: ["eksekutif"], scope: "executive_summary" }),
  walikelas: Object.freeze({ roles: ["komisi", "kesiswaan", "walikelas"], scope: "class_data" })
});

function adapterError(code, status = 403) {
  return Object.assign(new Error(code), { code, status });
}

function normalizeRoles(value) {
  if (!Array.isArray(value)) throw adapterError("source_roles_unavailable", 503);
  const allowed = new Set(ALL_ROLES);
  return [...new Set(value.map(role => String(role || "").trim().toLowerCase()).filter(role => allowed.has(role)))];
}

/**
 * Build a read-only execution plan after the caller has:
 * 1) authenticated the Supabase principal,
 * 2) resolved the exact verified Kesiswaan identity link,
 * 3) loaded the active Kesiswaan account and authoritative roles/classes.
 *
 * This helper does not fetch data, sign module tokens, or mutate records.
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
  if (!roles.some(role => policy.roles.includes(role))) {
    throw adapterError("kesiswaan_operation_forbidden", 403);
  }

  const kelas = Array.isArray(account.kelas)
    ? [...new Set(account.kelas.map(value => String(value || "").trim().toUpperCase()).filter(Boolean))]
    : [];
  const broadClassAccess = roles.includes("komisi") || roles.includes("kesiswaan");

  if (policy.scope === "class_data" && !broadClassAccess && !kelas.length) {
    throw adapterError("class_scope_missing", 403);
  }

  const scope = policy.scope === "class_data"
    ? (broadClassAccess
      ? { type: "all_classes", classes: [] }
      : { type: "assigned_classes", classes: kelas })
    : { type: policy.scope, classes: [] };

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
      type: scope.type,
      classes: Object.freeze(scope.classes)
    }),
    readOnly: true
  });
}

module.exports = { READ_POLICIES, createKesiswaanReadPlan };
