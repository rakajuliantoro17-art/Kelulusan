"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createSourceExecutionAdapter } = require("./source-execution-adapter");

const identity = { subject: "staff:verified-01", authProvider: "kesiswaan" };
function input(source = "kesiswaan", operation = "dashboard", overrides = {}) {
  return {
    source,
    operation,
    identity,
    plan: {
      source,
      operation,
      method: "GET",
      readOnly: true,
      fields: ["summary"],
      scope: { type: "authorized_summary" }
    },
    ...overrides
  };
}

test("dispatches to the explicitly registered source handler", async () => {
  const calls = [];
  const adapter = createSourceExecutionAdapter({
    handlers: {
      kesiswaan: async request => {
        calls.push(request);
        return { data: { total: 12 }, recordsSeen: 1 };
      }
    }
  });
  const result = await adapter.execute(input());
  assert.deepEqual(result, { data: { total: 12 }, recordsSeen: 1 });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].plan.readOnly, true);
  assert.equal(calls[0].signal.aborted, false);
});

test("fails closed when a source handler is not registered", async () => {
  const adapter = createSourceExecutionAdapter({ handlers: {} });
  await assert.rejects(adapter.execute(input("humas", "dashboard")), { code: "upstream_unavailable" });
});

test("rejects unknown source and unsupported operation", async () => {
  const adapter = createSourceExecutionAdapter({ handlers: {} });
  await assert.rejects(adapter.execute(input("unknown", "dashboard")), { code: "invalid_source" });
  await assert.rejects(adapter.execute(input("tu", "delete")), { code: "read_operation_not_allowed" });
});

test("rejects a write-capable or mismatched plan before handler invocation", async () => {
  let invoked = false;
  const adapter = createSourceExecutionAdapter({
    handlers: { kesiswaan: async () => { invoked = true; return { data: {} }; } }
  });
  await assert.rejects(adapter.execute(input("kesiswaan", "dashboard", {
    plan: { source: "kesiswaan", operation: "dashboard", method: "POST", readOnly: false, fields: ["*"], scope: {} }
  })), { code: "invalid_read_plan" });
  assert.equal(invoked, false);
});

test("requires an authenticated identity", async () => {
  const adapter = createSourceExecutionAdapter({
    handlers: { kesiswaan: async () => ({ data: {} }) }
  });
  await assert.rejects(adapter.execute(input("kesiswaan", "dashboard", { identity: null })), { code: "unauthenticated" });
});

test("passes an abort signal and returns timeout for a slow source", async () => {
  let signal;
  const adapter = createSourceExecutionAdapter({
    timeoutMs: 100,
    handlers: {
      kesiswaan: async request => {
        signal = request.signal;
        return new Promise(resolve => setTimeout(() => resolve({ data: {} }), 500));
      }
    }
  });
  await assert.rejects(adapter.execute(input()), { code: "timeout" });
  assert.equal(signal.aborted, true);
});

test("normalizes source handler failures without leaking provider messages", async () => {
  const adapter = createSourceExecutionAdapter({
    handlers: { kesiswaan: async () => { throw new Error("private SQL and credential detail"); } }
  });
  await assert.rejects(adapter.execute(input()), error => {
    assert.equal(error.code, "upstream_unavailable");
    assert.equal(error.message, "upstream_unavailable");
    assert.equal(error.message.includes("private SQL"), false);
    return true;
  });
});

test("rejects malformed response and invalid record counts", async () => {
  const noData = createSourceExecutionAdapter({
    handlers: { kesiswaan: async () => ({ rows: [] }) }
  });
  await assert.rejects(noData.execute(input()), { code: "source_response_invalid" });

  const badCount = createSourceExecutionAdapter({
    handlers: { kesiswaan: async () => ({ data: [], recordsSeen: -1 }) }
  });
  await assert.rejects(badCount.execute(input()), { code: "source_response_invalid" });
});

test("rejects invalid registry entries and timeout configuration", () => {
  assert.throws(() => createSourceExecutionAdapter({ handlers: { unknown: async () => ({ data: {} }) } }), {
    code: "invalid_source_handler"
  });
  assert.throws(() => createSourceExecutionAdapter({ handlers: {}, timeoutMs: 50 }), {
    code: "invalid_source_timeout"
  });
});
