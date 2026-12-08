"use strict";

const crypto = require("crypto");

const SOURCES = new Set(["akademik", "kesiswaan", "sarpras", "tu", "humas"]);
const OPERATIONS = new Set(["health_check", "read", "command", "sync", "webhook"]);
const AUTH_PROVIDERS = new Set(["supabase", "akademik", "kesiswaan", "sarpras"]);
const STATUSES = new Set(["succeeded", "pending", "partial_failed", "failed"]);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const IDEMPOTENCY_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{15,127}$/;

function integrationError(code, status = 400) {
  return Object.assign(new Error(code), { code, status });
}

function normalizeSource(value) {
  const source = String(value || "").trim().toLowerCase();
  if (!SOURCES.has(source)) throw integrationError("invalid_source");
  return source;
}

function normalizeOperation(value) {
  const operation = String(value || "").trim().toLowerCase();
  if (!OPERATIONS.has(operation)) throw integrationError("invalid_operation");
  return operation;
}

function normalizeActor(actor) {
  if (!actor || typeof actor !== "object" || Array.isArray(actor)) {
    throw integrationError("invalid_actor", 401);
  }
  const subject = typeof actor.subject === "string" ? actor.subject.trim() : "";
  const authProvider = String(actor.authProvider || "").trim().toLowerCase();
  if (!subject || subject.length > 160 || !AUTH_PROVIDERS.has(authProvider)) {
    throw integrationError("invalid_actor", 401);
  }
  return Object.freeze({ subject, authProvider });
}

function normalizePagination(input) {
  if (input === undefined || input === null) return Object.freeze({ page: 1, limit: 25 });
  if (typeof input !== "object" || Array.isArray(input)) throw integrationError("invalid_pagination");
  const page = input.page === undefined ? 1 : Number(input.page);
  const limit = input.limit === undefined ? 25 : Number(input.limit);
  if (!Number.isSafeInteger(page) || page < 1 || page > 1000 ||
      !Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
    throw integrationError("invalid_pagination");
  }
  return Object.freeze({ page, limit });
}

/**
 * Create an internal request context only after the caller has been authenticated
 * and authorized by the relevant module adapter. Never pass browser-supplied roles.
 */
function createRequestContext(input = {}) {
  const source = normalizeSource(input.source);
  const operation = normalizeOperation(input.operation);
  const actor = normalizeActor(input.actor);
  const requestId = input.requestId === undefined ? crypto.randomUUID() : String(input.requestId);
  const correlationId = input.correlationId === undefined ? crypto.randomUUID() : String(input.correlationId);
  if (!UUID_RE.test(requestId) || !UUID_RE.test(correlationId)) {
    throw integrationError("invalid_correlation_id");
  }
  const pagination = normalizePagination(input.pagination);
  const occurredAt = input.occurredAt === undefined ? new Date().toISOString() : String(input.occurredAt);
  if (!Number.isFinite(Date.parse(occurredAt))) throw integrationError("invalid_timestamp");

  return Object.freeze({
    requestId,
    correlationId,
    source,
    operation,
    actor,
    pagination,
    occurredAt
  });
}

function validateIdempotencyKey(value) {
  if (typeof value !== "string" || !IDEMPOTENCY_RE.test(value)) {
    throw integrationError("invalid_idempotency_key");
  }
  return value;
}

function normalizeError(error) {
  const code = String(error && error.code || "");
  const known = {
    unauthenticated: [401, "unauthenticated"],
    rate_limit_exceeded: [429, "rate_limit_exceeded"],
    rate_limit_store_unavailable: [503, "source_unavailable"],
    rate_limit_key_unavailable: [503, "source_unavailable"],
    authorization_dependencies_incomplete: [500, "integration_internal_error"],
    source_roles_unavailable: [503, "source_unavailable"],
    source_role_not_allowed: [403, "forbidden"],
    invalid_authenticated_subject: [401, "unauthenticated"],
    kesiswaan_projection_invalid: [502, "source_response_invalid"],
    audit_metadata_invalid: [503, "source_unavailable"],
    forbidden: [403, "forbidden"],
    invalid_request: [400, "invalid_request"],
    invalid_source: [400, "invalid_source"],
    invalid_operation: [400, "invalid_operation"],
    conflict: [409, "conflict"],
    timeout: [504, "source_timeout"],
    upstream_unavailable: [503, "source_unavailable"],
    source_disabled: [503, "source_disabled"],
    method_not_allowed: [405, "method_not_allowed"],
    unexpected_request_field: [400, "unexpected_request_field"],
    read_operation_not_allowed: [403, "forbidden"],
    invalid_actor: [401, "unauthenticated"],
    invalid_pagination: [400, "invalid_request"],
    invalid_correlation_id: [400, "invalid_request"],
    invalid_timestamp: [400, "invalid_request"],
    identity_link_not_found: [403, "forbidden"],
    identity_link_ambiguous: [403, "forbidden"],
    identity_link_revoked: [403, "forbidden"],
    identity_link_not_verified: [403, "forbidden"],
    identity_link_integrity_error: [503, "source_unavailable"],
    identity_registry_unavailable: [503, "source_unavailable"],
    kesiswaan_account_unavailable: [403, "forbidden"],
    kesiswaan_operation_forbidden: [403, "forbidden"],
    class_scope_missing: [403, "forbidden"],
    tu_business_role_required: [403, "forbidden"],
    humas_read_role_required: [403, "forbidden"],
    source_response_invalid: [502, "source_response_invalid"],
    sarpras_public_summary_invalid: [502, "source_response_invalid"],
    tu_units_invalid: [502, "source_response_invalid"],
    humas_dashboard_invalid: [502, "source_response_invalid"]
  };
  const mapped = known[code] || [500, "integration_internal_error"];
  return Object.freeze({ status: mapped[0], code: mapped[1] });
}

function count(value) {
  const number = Number(value || 0);
  return Number.isSafeInteger(number) && number >= 0 ? number : 0;
}

/**
 * Audit metadata deliberately excludes actor identifiers and arbitrary payloads.
 * Never pass raw provider responses, student identifiers, credentials, or PII here.
 */
function createSafeAuditMetadata(context, input = {}) {
  if (!context || !UUID_RE.test(context.requestId || "") || !UUID_RE.test(context.correlationId || "")) {
    throw integrationError("invalid_audit_context");
  }
  const status = String(input.status || "");
  if (!STATUSES.has(status)) throw integrationError("invalid_status");
  const durationMs = Number(input.durationMs || 0);
  if (!Number.isFinite(durationMs) || durationMs < 0) throw integrationError("invalid_duration");

  return Object.freeze({
    requestId: context.requestId,
    correlationId: context.correlationId,
    source: context.source,
    operation: context.operation,
    status,
    durationMs: Math.round(durationMs),
    recordsSeen: count(input.recordsSeen),
    recordsCreated: count(input.recordsCreated),
    recordsUpdated: count(input.recordsUpdated),
    occurredAt: context.occurredAt
  });
}

module.exports = {
  SOURCES,
  OPERATIONS,
  createRequestContext,
  createSafeAuditMetadata,
  normalizeError,
  validateIdempotencyKey
};
