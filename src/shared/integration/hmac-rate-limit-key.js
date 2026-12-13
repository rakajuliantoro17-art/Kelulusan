"use strict";

const { createHmac } = require("node:crypto");
const { isIP } = require("node:net");

function fail(code) {
  return Object.assign(new Error(code), { code, status: 503 });
}

/**
 * Create an opaque rate-limit key from the platform-provided request.ip.
 * Deliberately ignores forwarding headers and browser-provided identifiers.
 * The secret must be injected from a server-side secret manager/environment.
 */
function createHmacRateLimitKeyResolver({ secret } = {}) {
  if (typeof secret !== "string" || Buffer.byteLength(secret, "utf8") < 32) {
    throw Object.assign(new Error("rate_limit_secret_invalid"), { code: "rate_limit_secret_invalid", status: 500 });
  }

  return async function keyForRequest({ request, source, operation } = {}) {
    const ip = request && typeof request.ip === "string" ? request.ip.trim() : "";
    if (!ip || !isIP(ip)) throw fail("rate_limit_client_ip_unavailable");
    if (typeof source !== "string" || typeof operation !== "string") {
      throw fail("rate_limit_scope_invalid");
    }

    return createHmac("sha256", secret)
      .update(["pintuku-rate-limit-v1", source, operation, ip].join("\n"), "utf8")
      .digest("base64url");
  };
}

module.exports = { createHmacRateLimitKeyResolver };
