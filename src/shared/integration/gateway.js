"use strict";

const { createRequestContext, createSafeAuditMetadata, normalizeError } = require("./contract");
const { resolveExternalIdentity, resolveSameProjectIdentity } = require("./identity-resolver");
const { createKesiswaanReadPlan } = require("./kesiswaan-read-adapter");
const { createTuReadPlan } = require("./tu-read-adapter");
const { createHumasReadPlan } = require("./humas-read-adapter");

const OPERATIONS = Object.freeze({
  kesiswaan: new Set(["dashboard", "ringkasan", "eksekutif", "walikelas"]),
  tu: new Set(["units"]),
  humas: new Set(["dashboard"])
});

function gatewayError(code, status = 400) {
  return Object.assign(new Error(code), { code, status });
}

function buildReadPlan(source, operation, authz) {
  const common = { method: "GET", operation, identity: authz.identity };
  switch (source) {
    case "kesiswaan":
      return createKesiswaanReadPlan({
        ...common,
        externalSubject: authz.externalSubject,
        sourceAccount: authz.sourceAccount,
        roles: authz.roles
      });
    case "tu":
      return createTuReadPlan({ ...common, sourceRoles: authz.sourceRoles });
    case "humas":
      return createHumasReadPlan({ ...common, sourceRoles: authz.sourceRoles });
    default:
      throw gatewayError("invalid_source");
  }
}

/**
 * Framework-neutral, fail-closed Integration Gateway core.
 *
 * Required dependencies are server-side adapters. authenticate() must validate
 * the real source session; loadAuthorizationContext() must fetch source flags,
 * identity links, active account and authoritative roles from trusted stores.
 * executeRead() must call only the source's existing read-only API. A sanitizer
 * is mandatory for every source before data can leave the gateway.
 *
 * Public Akademik announcements and SARPRASIN public-summary remain on their
 * existing direct public endpoints and are intentionally outside this authenticated gateway.
 *
 * This module deliberately contains no database credentials, provider clients,
 * environment assumptions, or write/command/sync routes.
 */
function createIntegrationGateway(dependencies = {}) {
  const { authenticate, loadAuthorizationContext, executeRead, sanitizers, audit, rateLimit } = dependencies;
  if (typeof authenticate !== "function" ||
      typeof loadAuthorizationContext !== "function" ||
      typeof executeRead !== "function" ||
      !sanitizers || typeof sanitizers !== "object" ||
      typeof audit !== "function" || typeof rateLimit !== "function") {
    throw gatewayError("gateway_dependencies_incomplete", 500);
  }

  for (const source of Object.keys(OPERATIONS)) {
    if (typeof sanitizers[source] !== "function") {
      throw gatewayError("gateway_sanitizer_missing", 500);
    }
  }

  async function handle(request = {}) {
    const startedAt = Date.now();
    let context = null;
    let source = "akademik";
    try {
      if (String(request.method || "").toUpperCase() !== "POST") {
        throw gatewayError("method_not_allowed", 405);
      }
      const body = request.body;
      if (!body || typeof body !== "object" || Array.isArray(body)) {
        throw gatewayError("invalid_request");
      }
      const allowedKeys = new Set(["source", "operation", "pagination", "requestId", "correlationId"]);
      if (Object.keys(body).some(key => !allowedKeys.has(key))) {
        throw gatewayError("unexpected_request_field");
      }

      source = String(body.source || "").trim().toLowerCase();
      const operation = String(body.operation || "").trim().toLowerCase();
      if (!Object.hasOwn(OPERATIONS, source)) throw gatewayError("invalid_source");
      if (!OPERATIONS[source].has(operation)) throw gatewayError("read_operation_not_allowed", 403);

      // Distributed rate limiting runs before authentication and must derive its
      // key from trusted platform metadata, never a browser-supplied identity.
      const limit = await rateLimit({ request, source, operation });
      if (!limit || limit.allowed !== true) {
        const error = gatewayError("rate_limit_exceeded", 429);
        error.retryAfterSeconds = Number.isSafeInteger(limit && limit.retryAfterSeconds) ? limit.retryAfterSeconds : 60;
        throw error;
      }

      // Authentication is always performed by the server-side module verifier.
      const principal = await authenticate(request);
      if (!principal || principal.authenticated !== true || typeof principal.userId !== "string") {
        throw gatewayError("unauthenticated", 401);
      }

      const authz = await loadAuthorizationContext({ source, principal, request });
      if (!authz || authz.sourceEnabled !== true) {
        throw gatewayError("source_disabled", 503);
      }

      let identity;
      if (source === "tu" || source === "humas") {
        identity = resolveSameProjectIdentity({
          source,
          userId: principal.userId,
          authenticated: true
        });
      } else {
        identity = resolveExternalIdentity({
          source,
          externalSubject: authz.externalSubject,
          sourceEnabled: authz.sourceEnabled,
          links: authz.links
        });
      }

      const actor = { subject: identity.subject, authProvider: identity.authProvider };
      context = createRequestContext({
        source,
        operation: "read",
        actor,
        requestId: body.requestId,
        correlationId: body.correlationId,
        pagination: body.pagination
      });

      const plan = buildReadPlan(source, operation, { ...authz, identity });
      const raw = await executeRead({ source, operation, plan, identity, authz, context });
      if (!raw || typeof raw !== "object" || !Object.hasOwn(raw, "data")) {
        throw gatewayError("source_response_invalid", 502);
      }
      const data = await sanitizers[source](raw.data, { source, operation, plan, identity });
      const metadata = createSafeAuditMetadata(context, {
        status: "succeeded",
        durationMs: Date.now() - startedAt,
        recordsSeen: raw.recordsSeen
      });
      await audit(metadata);

      return Object.freeze({
        status: 200,
        body: Object.freeze({
          ok: true,
          requestId: context.requestId,
          correlationId: context.correlationId,
          source,
          operation,
          data
        })
      });
    } catch (error) {
      const normalized = normalizeError(error);
      if (context) {
        try {
          await audit(createSafeAuditMetadata(context, {
            status: "failed",
            durationMs: Date.now() - startedAt
          }));
        } catch (_) {
          // Audit failure must never replace the safe public error.
        }
      }
      return Object.freeze({
        status: normalized.status,
        body: Object.freeze({
          ok: false,
          requestId: context && context.requestId || null,
          correlationId: context && context.correlationId || null,
          error: normalized.code,
          ...(normalized.status === 429 && Number.isSafeInteger(error && error.retryAfterSeconds) ? { retryAfterSeconds: error.retryAfterSeconds } : {})
        })
      });
    }
  }

  return Object.freeze({ handle });
}

module.exports = { OPERATIONS, createIntegrationGateway };
