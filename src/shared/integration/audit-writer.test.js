"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { createPersistentAuditWriter, AUDIT_FIELDS } = require("./audit-writer");

function validRow(overrides = {}) {
  return {
    requestId: "11111111-1111-4111-8111-111111111111",
    correlationId: "22222222-2222-4222-8222-222222222222",
    source: "humas",
    operation: "read",
    status: "succeeded",
    durationMs: 3,
    recordsSeen: 2,
    recordsCreated: 0,
    recordsUpdated: 0,
    occurredAt: "2026-12-08T00:00:00.000Z",
    ...overrides
  };
}

test("writes only the explicit privacy-safe audit contract", async () => {
  let saved;
  const write = createPersistentAuditWriter({ insert: async row => { saved = row; } });
  const row = validRow();
  await write(row);
  assert.deepEqual(saved, row);
  assert.equal(Object.isFrozen(saved), true);
  assert.deepEqual(Object.keys(saved).sort(), [...AUDIT_FIELDS].sort());
});

test("rejects PII and arbitrary metadata fields", async () => {
  const write = createPersistentAuditWriter({ insert: async () => {} });
  await assert.rejects(write({ ...validRow(), subject: "student-123" }), { code: "audit_metadata_invalid" });
  await assert.rejects(write({ requestId: "id", subject: "student-123" }), { code: "audit_metadata_invalid" });
});

test("rejects malformed identifiers, source, operation, and status", async () => {
  const write = createPersistentAuditWriter({ insert: async () => {} });
  for (const overrides of [
    { requestId: "not-a-uuid" },
    { correlationId: "not-a-uuid" },
    { source: "untrusted-source" },
    { operation: "write-anything" },
    { status: "unknown" }
  ]) {
    await assert.rejects(write(validRow(overrides)), { code: "audit_metadata_invalid" });
  }
});

test("rejects non-integer, negative, and unsafe counters or duration", async () => {
  const write = createPersistentAuditWriter({ insert: async () => {} });
  for (const overrides of [
    { durationMs: -1 },
    { durationMs: 1.5 },
    { recordsSeen: -1 },
    { recordsCreated: Number.MAX_SAFE_INTEGER + 1 },
    { recordsUpdated: "1" }
  ]) {
    await assert.rejects(write(validRow(overrides)), { code: "audit_metadata_invalid" });
  }
});

test("rejects non-canonical timestamps", async () => {
  const write = createPersistentAuditWriter({ insert: async () => {} });
  await assert.rejects(write(validRow({ occurredAt: "yesterday" })), { code: "audit_metadata_invalid" });
  await assert.rejects(write(validRow({ occurredAt: "2026-12-08T00:00:00Z" })), { code: "audit_metadata_invalid" });
});

test("propagates durable insert failure for the gateway to fail closed", async () => {
  const write = createPersistentAuditWriter({ insert: async () => { throw new Error("store unavailable"); } });
  await assert.rejects(write(validRow()), /store unavailable/);
});
