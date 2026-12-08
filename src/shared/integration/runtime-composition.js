"use strict";

const { createIntegrationGateway } = require("./gateway");
const { createSourceExecutionAdapter } = require("./source-execution-adapter");
const { createPortalReadModel } = require("./portal-read-model");

function runtimeError(code) {
  return Object.assign(new Error(code), { code, status: 500 });
}

/**
 * Compose the existing read-only integration components from explicitly
 * supplied server-side dependencies.
 *
 * This factory deliberately does not create database clients, read process
 * environment variables, register HTTP routes, or enable any source by itself.
 * Callers must supply authenticated resolvers, source handlers, sanitizers,
 * and durable audit storage. Missing source handlers remain fail-closed in
 * SourceExecutionAdapter.
 */
function createIntegrationRuntime(dependencies = {}) {
  const {
    authenticate,
    loadAuthorizationContext,
    handlers,
    sanitizers,
    audit,
    rateLimit,
    resolveDashboardReads,
    timeoutMs
  } = dependencies;

  if (typeof authenticate !== "function" ||
      typeof loadAuthorizationContext !== "function" ||
      typeof audit !== "function" || typeof rateLimit !== "function" ||
      typeof resolveDashboardReads !== "function") {
    throw runtimeError("runtime_dependencies_incomplete");
  }
  if (!handlers || typeof handlers !== "object" || Array.isArray(handlers)) {
    throw runtimeError("runtime_source_handlers_required");
  }
  if (!sanitizers || typeof sanitizers !== "object" || Array.isArray(sanitizers)) {
    throw runtimeError("runtime_sanitizers_required");
  }

  const sourceExecution = createSourceExecutionAdapter({
    handlers,
    ...(timeoutMs === undefined ? {} : { timeoutMs })
  });

  const gateway = createIntegrationGateway({
    authenticate,
    loadAuthorizationContext,
    executeRead: input => sourceExecution.execute(input),
    sanitizers,
    audit,
    rateLimit
  });

  const portalReadModel = createPortalReadModel({
    gateway,
    resolveDashboardReads
  });

  return Object.freeze({
    gateway,
    portalReadModel,
    sourceExecution
  });
}

module.exports = { createIntegrationRuntime };
