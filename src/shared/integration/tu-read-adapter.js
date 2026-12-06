"use strict";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TU_ACCESS_ROLES = Object.freeze([
  "principal", "head_tu", "fo_coordinator", "fo_receptionist", "unit_officer", "tu_operator"
]);
const UNIT_FIELDS = Object.freeze([
  "id", "unit_code", "unit_name", "unit_type", "parent_unit_id", "sort_order"
]);

function adapterError(code, status = 403) {
  return Object.assign(new Error(code), { code, status });
}

function createTuReadPlan(input = {}) {
  if (String(input.method || "").toUpperCase() !== "GET") {
    throw adapterError("read_only_method_required", 405);
  }
  const identity = input.identity;
  if (!identity || identity.authProvider !== "supabase" ||
      typeof identity.subject !== "string" || !UUID_RE.test(identity.subject)) {
    throw adapterError("authenticated_portal_identity_required", 401);
  }
  const roles = Array.isArray(input.sourceRoles) ? [...new Set(input.sourceRoles)] : [];
  if (!roles.some(role => TU_ACCESS_ROLES.includes(role))) {
    throw adapterError("tu_business_role_required", 403);
  }
  const operation = String(input.operation || "").trim().toLowerCase();
  if (operation !== "units") {
    throw adapterError("tu_operation_not_allowed", 400);
  }
  return Object.freeze({
    source: "tu",
    operation,
    method: "GET",
    actor: Object.freeze({ subject: identity.subject.toLowerCase(), authProvider: "supabase" }),
    sourceRoles: Object.freeze(roles.filter(role => TU_ACCESS_ROLES.includes(role))),
    scope: Object.freeze({ type: "active_unit_directory" }),
    fields: UNIT_FIELDS,
    readOnly: true,
    cacheControl: "no-store"
  });
}

function sanitizeTuUnits(input) {
  if (!Array.isArray(input)) throw adapterError("tu_units_invalid", 502);
  return Object.freeze(input.map(unit => {
    if (!unit || typeof unit !== "object" || Array.isArray(unit) ||
        typeof unit.id !== "string" || !UUID_RE.test(unit.id) ||
        typeof unit.unit_code !== "string" || typeof unit.unit_name !== "string" ||
        typeof unit.unit_type !== "string" ||
        (unit.parent_unit_id !== null && unit.parent_unit_id !== undefined &&
          (typeof unit.parent_unit_id !== "string" || !UUID_RE.test(unit.parent_unit_id))) ||
        !Number.isFinite(Number(unit.sort_order))) {
      throw adapterError("tu_units_invalid", 502);
    }
    return Object.freeze({
      id: unit.id,
      unit_code: unit.unit_code,
      unit_name: unit.unit_name,
      unit_type: unit.unit_type,
      parent_unit_id: unit.parent_unit_id || null,
      sort_order: Number(unit.sort_order)
    });
  }));
}

module.exports = { TU_ACCESS_ROLES, UNIT_FIELDS, createTuReadPlan, sanitizeTuUnits };
