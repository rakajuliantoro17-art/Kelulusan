"use strict";

const FIELDS = Object.freeze([
  "requestId", "correlationId", "source", "operation", "status",
  "durationMs", "recordsSeen", "recordsCreated", "recordsUpdated", "occurredAt"
]);
const SOURCES = new Set(["akademik", "kesiswaan", "sarpras", "tu", "humas"]);
const OPERATIONS = new Set(["health_check", "read", "command", "sync", "webhook"]);
const STATUSES = new Set(["succeeded", "pending", "partial_failed", "failed"]);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function fail(code) {
  return Object.assign(new Error(code), { code, status: 503 });
}

function validateMetadata(metadata) {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) {
    throw fail("audit_metadata_invalid");
  }
  if (Object.keys(metadata).length !== FIELDS.length ||
      FIELDS.some(key => !Object.hasOwn(metadata, key))) {
    throw fail("audit_metadata_invalid");
  }
  if (!UUID_RE.test(metadata.requestId) || !UUID_RE.test(metadata.correlationId) ||
      !SOURCES.has(metadata.source) || !OPERATIONS.has(metadata.operation) ||
      !STATUSES.has(metadata.status)) {
    throw fail("audit_metadata_invalid");
  }
  for (const key of ["durationMs", "recordsSeen", "recordsCreated", "recordsUpdated"]) {
    if (!Number.isSafeInteger(metadata[key]) || metadata[key] < 0) {
      throw fail("audit_metadata_invalid");
    }
  }
  if (typeof metadata.occurredAt !== "string" ||
      !Number.isFinite(Date.parse(metadata.occurredAt)) ||
      new Date(metadata.occurredAt).toISOString() !== metadata.occurredAt) {
    throw fail("audit_metadata_invalid");
  }
}

/** Adapter for a server-side durable insert function (DB/RPC/queue). */
function createPersistentAuditWriter({ insert } = {}) {
  if (typeof insert !== "function") throw fail("audit_writer_dependency_required");
  return async function writeAudit(metadata) {
    validateMetadata(metadata);
    const row = {};
    for (const key of FIELDS) row[key] = metadata[key];
    await insert(Object.freeze(row));
  };
}

module.exports = { AUDIT_FIELDS: FIELDS, createPersistentAuditWriter };
