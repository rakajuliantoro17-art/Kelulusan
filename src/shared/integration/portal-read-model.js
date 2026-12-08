"use strict";

const crypto = require("crypto");

const READS = Object.freeze({
  kesiswaan: new Set(["dashboard", "ringkasan", "eksekutif", "walikelas"]),
  tu: new Set(["units"]),
  humas: new Set(["dashboard"])
});

function modelError(code, status = 400) {
  return Object.assign(new Error(code), { code, status });
}

/**
 * Build a portal-level read model by fanning out only the source reads returned
 * by a trusted server-side authorization resolver. Browser input cannot choose
 * modules, operations, roles, classes, or filters.
 *
 * resolveDashboardReads(request) must authenticate the caller and derive the
 * permitted private module operations from authoritative role/scope records.
 * Public Akademik announcements and SARPRASIN public-summary are deliberately
 * consumed from their existing direct public endpoints, not this read model.
 * gateway.handle() remains responsible for authenticating and authorizing each
 * source read again at its own boundary.
 */
function createPortalReadModel({ gateway, resolveDashboardReads } = {}) {
  if (!gateway || typeof gateway.handle !== "function" ||
      typeof resolveDashboardReads !== "function") {
    throw modelError("read_model_dependencies_incomplete", 500);
  }

  async function handle(request = {}) {
    if (String(request.method || "").toUpperCase() !== "GET") {
      return Object.freeze({ status: 405, body: Object.freeze({ ok: false, error: "method_not_allowed" }) });
    }

    let allowedReads;
    try {
      allowedReads = await resolveDashboardReads(request);
    } catch (_) {
      return Object.freeze({ status: 503, body: Object.freeze({ ok: false, error: "authorization_unavailable" }) });
    }

    if (!Array.isArray(allowedReads) || allowedReads.length > Object.keys(READS).length) {
      return Object.freeze({ status: 503, body: Object.freeze({ ok: false, error: "authorization_policy_invalid" }) });
    }
    if (allowedReads.length === 0) {
      return Object.freeze({ status: 403, body: Object.freeze({ ok: false, error: "no_module_access" }) });
    }

    const seen = new Set();
    for (const entry of allowedReads) {
      if (!entry || typeof entry !== "object" || Array.isArray(entry) ||
          Object.keys(entry).some(key => key !== "source" && key !== "operation")) {
        return Object.freeze({ status: 503, body: Object.freeze({ ok: false, error: "authorization_policy_invalid" }) });
      }
      const source = String(entry.source || "").trim().toLowerCase();
      const operation = String(entry.operation || "").trim().toLowerCase();
      if (!Object.hasOwn(READS, source) || !READS[source].has(operation) || seen.has(source)) {
        return Object.freeze({ status: 503, body: Object.freeze({ ok: false, error: "authorization_policy_invalid" }) });
      }
      seen.add(source);
    }

    const correlationId = crypto.randomUUID();
    const results = await Promise.all(allowedReads.map(async entry => {
      const source = String(entry.source).trim().toLowerCase();
      const operation = String(entry.operation).trim().toLowerCase();
      try {
        const result = await gateway.handle({
          method: "POST",
          headers: request.headers,
          cookies: request.cookies,
          url: request.url,
          body: { source, operation, correlationId }
        });
        if (!result || !Number.isInteger(result.status) || !result.body || result.body.ok !== true) {
          const error = result && result.body && typeof result.body.error === "string"
            ? result.body.error
            : "source_unavailable";
          return { source, ok: false, error };
        }
        return { source, ok: true, data: result.body.data };
      } catch (_) {
        return { source, ok: false, error: "source_unavailable" };
      }
    }));

    const modules = {};
    for (const result of results) {
      modules[result.source] = result.ok
        ? Object.freeze({ status: "available", data: result.data })
        : Object.freeze({ status: "unavailable", error: result.error });
    }
    const succeeded = results.filter(result => result.ok).length;
    const status = succeeded === 0 ? 503 : 200;

    return Object.freeze({
      status,
      body: Object.freeze({
        ok: succeeded > 0,
        partial: succeeded > 0 && succeeded < results.length,
        correlationId,
        availableModules: succeeded,
        totalAuthorizedModules: results.length,
        modules: Object.freeze(modules)
      })
    });
  }

  return Object.freeze({ handle });
}

module.exports = { READS, createPortalReadModel };
