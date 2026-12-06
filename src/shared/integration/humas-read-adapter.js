"use strict";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const READ_ROLES = Object.freeze(["staff_humas", "vice_principal_humas", "principal"]);
const SUMMARY_FIELDS = Object.freeze([
  "total_partners", "active_partners", "total_agreements",
  "in_process", "active_agreements", "expiring_soon"
]);

function adapterError(code, status = 403) {
  return Object.assign(new Error(code), { code, status });
}

function createHumasReadPlan(input = {}) {
  if (String(input.method || "").toUpperCase() !== "GET") {
    throw adapterError("read_only_method_required", 405);
  }
  const identity = input.identity;
  if (!identity || identity.authProvider !== "supabase" ||
      typeof identity.subject !== "string" || !UUID_RE.test(identity.subject)) {
    throw adapterError("authenticated_portal_identity_required", 401);
  }
  const roles = Array.isArray(input.sourceRoles) ? [...new Set(input.sourceRoles)] : [];
  if (!roles.some(role => READ_ROLES.includes(role))) {
    throw adapterError("humas_read_role_required", 403);
  }
  const operation = String(input.operation || "").trim().toLowerCase();
  if (operation !== "dashboard") {
    throw adapterError("humas_operation_not_allowed", 400);
  }
  return Object.freeze({
    source: "humas",
    operation,
    method: "GET",
    actor: Object.freeze({ subject: identity.subject.toLowerCase(), authProvider: "supabase" }),
    sourceRoles: Object.freeze(roles.filter(role => READ_ROLES.includes(role))),
    scope: Object.freeze({ type: "humas_dashboard_aggregate" }),
    fields: SUMMARY_FIELDS,
    readOnly: true,
    cacheControl: "no-store"
  });
}

/**
 * Project the database dashboard RPC result to its documented aggregate fields.
 * Never pass raw rows, partner contacts, agreements, or workflow events through.
 */
function sanitizeHumasDashboard(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw adapterError("humas_dashboard_invalid", 502);
  }
  const output = {};
  for (const key of SUMMARY_FIELDS) {
    const value = input[key];
    if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
      throw adapterError("humas_dashboard_invalid", 502);
    }
    output[key] = value;
  }
  return Object.freeze(output);
}

module.exports = { READ_ROLES, SUMMARY_FIELDS, createHumasReadPlan, sanitizeHumasDashboard };
