"use strict";

const { isIP } = require("node:net");

function fail(code) {
  return Object.assign(new Error(code), { code, status: 500 });
}

/**
 * Adapt Vercel's official ipAddress(request) helper to the HTTP runtime.
 * Inject the imported helper from @vercel/functions at the route boundary;
 * this module never reads request headers or invents an IP fallback.
 */
function createVercelTrustedIpResolver({ ipAddress } = {}) {
  if (typeof ipAddress !== "function") throw fail("vercel_ip_address_helper_required");

  return async function resolveTrustedIp(request) {
    if (!request || typeof request !== "object") return undefined;
    let value;
    try {
      value = await ipAddress(request);
    } catch (_) {
      return undefined;
    }
    const ip = typeof value === "string" ? value.trim() : "";
    return ip && isIP(ip) ? ip : undefined;
  };
}

module.exports = { createVercelTrustedIpResolver };
