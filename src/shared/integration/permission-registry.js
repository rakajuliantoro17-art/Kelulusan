"use strict";

const { READ_POLICIES: KESISWAAN_POLICIES } = require("./kesiswaan-read-adapter");
const { TU_ACCESS_ROLES } = require("./tu-read-adapter");
const { READ_ROLES: HUMAS_READ_ROLES } = require("./humas-read-adapter");

function permissionError(code, status = 403) {
  return Object.assign(new Error(code), { code, status });
}

function freezePolicy(source, operation, identityMode, allowedRoles, scope, sourceOwnedAuthorization = true) {
  return Object.freeze({
    source,
    operation,
    identityMode,
    allowedRoles: Object.freeze([...allowedRoles]),
    roleRequired: allowedRoles.length > 0,
    scope,
    sourceOwnedAuthorization
  });
}

const POLICIES = Object.freeze({
  akademik: Object.freeze({
    announcements: freezePolicy("akademik", "announcements", "public_direct_source", [], "published_announcements")
  }),
  kesiswaan: Object.freeze(Object.fromEntries(
    Object.entries(KESISWAAN_POLICIES).map(([operation, policy]) => [
      operation,
      freezePolicy("kesiswaan", operation, "verified_linked_identity", policy.roles, policy.scope)
    ])
  )),
  sarpras: Object.freeze({
    "public-summary": freezePolicy("sarpras", "public-summary", "public_direct_source", [], "published_public_aggregate")
  }),
  tu: Object.freeze({
    units: freezePolicy("tu", "units", "same_project_supabase_identity", TU_ACCESS_ROLES, "active_unit_directory")
  }),
  humas: Object.freeze({
    dashboard: freezePolicy("humas", "dashboard", "same_project_supabase_identity", HUMAS_READ_ROLES, "humas_dashboard_aggregate")
  })
});

function normalizeKey(value) {
  return String(value || "").trim().toLowerCase();
}

/**
 * Return the central, read-only description of an existing module policy.
 * This registry does not replace the source adapter's final authorization.
 */
function getPermissionPolicy(input = {}) {
  const source = normalizeKey(input.source);
  const operation = normalizeKey(input.operation);
  if (!Object.hasOwn(POLICIES, source)) throw permissionError("invalid_source", 400);
  const policy = POLICIES[source][operation];
  if (!policy) throw permissionError("permission_operation_not_registered", 403);
  return policy;
}

/**
 * Perform only a coarse preflight against the authoritative role list supplied
 * by the source module. Class/unit scoping and final authorization stay inside
 * the source module's existing adapter and data API.
 */
function checkPermissionPreconditions(input = {}) {
  const policy = getPermissionPolicy(input);
  if (policy.identityMode !== "public_direct_source" && input.identityVerified !== true) {
    throw permissionError("verified_identity_required", 401);
  }

  if (policy.roleRequired) {
    if (!Array.isArray(input.sourceRoles)) throw permissionError("source_roles_unavailable", 503);
    const roles = new Set(input.sourceRoles.map(normalizeKey).filter(Boolean));
    if (!policy.allowedRoles.some(role => roles.has(role))) {
      throw permissionError("source_role_not_allowed", 403);
    }
  }

  return Object.freeze({
    allowed: true,
    source: policy.source,
    operation: policy.operation,
    scope: policy.scope,
    finalAuthorization: policy.identityMode === "public_direct_source" ? "source_endpoint" : "source_module"
  });
}

module.exports = { POLICIES, getPermissionPolicy, checkPermissionPreconditions };
