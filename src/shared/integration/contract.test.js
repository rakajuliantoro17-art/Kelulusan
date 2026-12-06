"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  createRequestContext,
  createSafeAuditMetadata,
  normalizeError,
  validateIdempotencyKey
} = require("./contract");

const actor = { subject: "internal-user-123", authProvider: "supabase" };

test("creates a canonical internal request context with bounded defaults", () => {
  const context = createRequestContext({ source: "Akademik", operation: "read", actor });
  assert.equal(context.source, "akademik");
  assert.deepEqual(context.pagination, { page: 1, limit: 25 });
  assert.match(context.requestId, /^[0-9a-f-]{36}$/i);
  assert.match(context.correlationId, /^[0-9a-f-]{36}$/i);
  assert.equal(Object.isFrozen(context), true);
  assert.equal(Object.isFrozen(context.actor), true);
});

test("accepts an explicit correlation ID to join workflow steps", () => {
  const id = "9c859d0b-c7bd-4f49-9a44-6f19c6a4e9ad";
  const context = createRequestContext({ source: "tu", operation: "command", actor, correlationId: id });
  assert.equal(context.correlationId, id);
});

test("rejects unknown integration sources", () => {
  assert.throws(() => createRequestContext({ source: "unknown", operation: "read", actor }), { code: "invalid_source" });
});

test("rejects unknown operations", () => {
  assert.throws(() => createRequestContext({ source: "tu", operation: "delete-all", actor }), { code: "invalid_operation" });
});

test("rejects missing or malformed trusted actor context", () => {
  assert.throws(() => createRequestContext({ source: "tu", operation: "read" }), { code: "invalid_actor" });
  assert.throws(() => createRequestContext({ source: "tu", operation: "read", actor: { subject: "x", authProvider: "browser" } }), { code: "invalid_actor" });
});

test("does not accept browser role claims as a substitute for an actor", () => {
  assert.throws(() => createRequestContext({ source: "tu", operation: "read", actor: { role: "principal" } }), { code: "invalid_actor" });
});

test("rejects malformed request and correlation IDs", () => {
  assert.throws(() => createRequestContext({ source: "tu", operation: "read", actor, requestId: "not-a-uuid" }), { code: "invalid_correlation_id" });
  assert.throws(() => createRequestContext({ source: "tu", operation: "read", actor, correlationId: "not-a-uuid" }), { code: "invalid_correlation_id" });
});

test("enforces pagination limits", () => {
  assert.deepEqual(createRequestContext({ source: "tu", operation: "read", actor, pagination: { page: 2, limit: 100 } }).pagination, { page: 2, limit: 100 });
  assert.throws(() => createRequestContext({ source: "tu", operation: "read", actor, pagination: { page: 0, limit: 25 } }), { code: "invalid_pagination" });
  assert.throws(() => createRequestContext({ source: "tu", operation: "read", actor, pagination: { page: 1, limit: 101 } }), { code: "invalid_pagination" });
});

test("rejects invalid timestamps", () => {
  assert.throws(() => createRequestContext({ source: "tu", operation: "read", actor, occurredAt: "invalid" }), { code: "invalid_timestamp" });
});

test("requires a strong idempotency key format", () => {
  assert.equal(validateIdempotencyKey("workflow:step-123456"), "workflow:step-123456");
  assert.throws(() => validateIdempotencyKey("short"), { code: "invalid_idempotency_key" });
  assert.throws(() => validateIdempotencyKey("contains spaces 123"), { code: "invalid_idempotency_key" });
});

test("maps known provider errors without exposing provider messages", () => {
  assert.deepEqual(normalizeError({ code: "forbidden", message: "private provider detail" }), { status: 403, code: "forbidden" });
  assert.deepEqual(normalizeError({ code: "timeout", message: "secret URL" }), { status: 504, code: "source_timeout" });
  assert.deepEqual(normalizeError({ code: "unknown", message: "sensitive data" }), { status: 500, code: "integration_internal_error" });
});

test("builds privacy-safe audit metadata without actor or payload fields", () => {
  const context = createRequestContext({ source: "kesiswaan", operation: "read", actor });
  const metadata = createSafeAuditMetadata(context, { status: "succeeded", durationMs: 12.4, recordsSeen: 7 });
  assert.equal(metadata.recordsSeen, 7);
  assert.equal(metadata.durationMs, 12);
  assert.equal(Object.hasOwn(metadata, "actor"), false);
  assert.equal(Object.hasOwn(metadata, "subject"), false);
  assert.equal(Object.hasOwn(metadata, "payload"), false);
  assert.equal(Object.isFrozen(metadata), true);
});

test("rejects unsafe audit states and invalid metrics", () => {
  const context = createRequestContext({ source: "sarpras", operation: "sync", actor });
  assert.throws(() => createSafeAuditMetadata(context, { status: "unknown" }), { code: "invalid_status" });
  assert.throws(() => createSafeAuditMetadata(context, { status: "failed", durationMs: -1 }), { code: "invalid_duration" });
});

test("sanitizes invalid counters to zero", () => {
  const context = createRequestContext({ source: "humas", operation: "read", actor });
  const metadata = createSafeAuditMetadata(context, { status: "pending", recordsSeen: -9, recordsCreated: "NaN" });
  assert.equal(metadata.recordsSeen, 0);
  assert.equal(metadata.recordsCreated, 0);
});
