"use strict";

const SOURCE_OPERATIONS = Object.freeze({
  akademik: new Set(["announcements"]),
  kesiswaan: new Set(["dashboard", "ringkasan", "eksekutif", "walikelas"]),
  sarpras: new Set(["public-summary"]),
  tu: new Set(["units"]),
  humas: new Set(["dashboard"])
});

function executorError(code, status = 503) {
  return Object.assign(new Error(code), { code, status });
}

function validateExecution(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw executorError("invalid_request", 400);
  }
  const source = String(input.source || "").trim().toLowerCase();
  const operation = String(input.operation || "").trim().toLowerCase();
  if (!Object.hasOwn(SOURCE_OPERATIONS, source)) throw executorError("invalid_source", 400);
  if (!SOURCE_OPERATIONS[source].has(operation)) throw executorError("read_operation_not_allowed", 403);

  const plan = input.plan;
  if (!plan || typeof plan !== "object" || Array.isArray(plan) ||
      plan.source !== source || plan.operation !== operation ||
      String(plan.method || "").toUpperCase() !== "GET" || plan.readOnly !== true ||
      !Array.isArray(plan.fields) || plan.fields.length === 0 ||
      !plan.scope || typeof plan.scope !== "object" || Array.isArray(plan.scope)) {
    throw executorError("invalid_read_plan", 403);
  }
  if (!input.identity || typeof input.identity.subject !== "string" ||
      typeof input.identity.authProvider !== "string") {
    throw executorError("unauthenticated", 401);
  }
  return { source, operation, plan };
}

/**
 * Create a strict registry for source-owned read handlers.
 *
 * This registry does not create provider clients or infer database schemas.
 * Each handler must be implemented against its module's existing server-side
 * read API. Only explicitly registered handlers can execute.
 */
function createSourceExecutionAdapter({ handlers, timeoutMs = 5000 } = {}) {
  if (!handlers || typeof handlers !== "object" || Array.isArray(handlers)) {
    throw executorError("source_handlers_required", 500);
  }
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 100 || timeoutMs > 30000) {
    throw executorError("invalid_source_timeout", 500);
  }

  const registry = Object.create(null);
  for (const [source, handler] of Object.entries(handlers)) {
    if (!Object.hasOwn(SOURCE_OPERATIONS, source) || typeof handler !== "function") {
      throw executorError("invalid_source_handler", 500);
    }
    registry[source] = handler;
  }

  async function execute(input) {
    const { source, operation, plan } = validateExecution(input);
    const handler = registry[source];
    if (typeof handler !== "function") throw executorError("upstream_unavailable", 503);

    const controller = new AbortController();
    let timeout;
    try {
      const result = await Promise.race([
        Promise.resolve().then(() => handler(Object.freeze({
          source,
          operation,
          plan,
          identity: input.identity,
          authz: input.authz,
          context: input.context,
          signal: controller.signal
        }))),
        new Promise((_, reject) => {
          timeout = setTimeout(() => {
            controller.abort();
            reject(executorError("timeout", 504));
          }, timeoutMs);
        })
      ]);

      if (!result || typeof result !== "object" || Array.isArray(result) ||
          !Object.hasOwn(result, "data")) {
        throw executorError("source_response_invalid", 502);
      }
      const recordsSeen = result.recordsSeen === undefined ? 0 : Number(result.recordsSeen);
      if (!Number.isSafeInteger(recordsSeen) || recordsSeen < 0) {
        throw executorError("source_response_invalid", 502);
      }
      return Object.freeze({ data: result.data, recordsSeen });
    } catch (error) {
      if (error && ["timeout", "source_response_invalid"].includes(error.code)) throw error;
      throw executorError("upstream_unavailable", 503);
    } finally {
      if (timeout) clearTimeout(timeout);
    }
  }

  return Object.freeze({ execute });
}

module.exports = { SOURCE_OPERATIONS, createSourceExecutionAdapter };
