"use strict";

function httpError(code, status) {
  return Object.assign(new Error(code), { code, status });
}

function readContentType(request) {
  const headers = request && request.headers || {};
  const value = headers["content-type"] || headers["Content-Type"] || "";
  return Array.isArray(value) ? String(value[0] || "") : String(value);
}

function readContentLength(request) {
  const headers = request && request.headers || {};
  const value = headers["content-length"] || headers["Content-Length"];
  if (value === undefined) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : NaN;
}

function parseJsonBody(request, maxBodyBytes) {
  const declaredLength = readContentLength(request);
  if (Number.isNaN(declaredLength)) throw httpError("invalid_content_length", 400);
  if (declaredLength !== null && declaredLength > maxBodyBytes) {
    throw httpError("payload_too_large", 413);
  }

  let body = request.body;
  let byteLength;
  if (Buffer.isBuffer(body)) {
    byteLength = body.byteLength;
    body = body.toString("utf8");
  } else if (typeof body === "string") {
    byteLength = Buffer.byteLength(body, "utf8");
  } else if (body && typeof body === "object") {
    if (Array.isArray(body)) throw httpError("invalid_request", 400);
    let serialized;
    try {
      serialized = JSON.stringify(body);
    } catch (_) {
      throw httpError("invalid_request", 400);
    }
    byteLength = Buffer.byteLength(serialized, "utf8");
  } else {
    throw httpError("invalid_json_body", 400);
  }

  if (byteLength > maxBodyBytes) throw httpError("payload_too_large", 413);
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch (_) {
      throw httpError("invalid_json_body", 400);
    }
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw httpError("invalid_request", 400);
  }
  return body;
}

function applyPrivateResponseHeaders(response) {
  const headers = {
    "Cache-Control": "private, no-store, max-age=0",
    "Pragma": "no-cache",
    "Expires": "0",
    "Content-Type": "application/json; charset=utf-8",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Vary": "Authorization, Cookie"
  };
  for (const [name, value] of Object.entries(headers)) {
    if (typeof response.setHeader === "function") response.setHeader(name, value);
  }
}

function send(response, status, body) {
  if (typeof response.status === "function" && typeof response.json === "function") {
    return response.status(status).json(body);
  }
  response.statusCode = status;
  if (typeof response.end === "function") return response.end(JSON.stringify(body));
  return undefined;
}

/**
 * Adapt the framework-neutral gateway to a Vercel/Node serverless request.
 * resolveTrustedIp, when supplied, must be backed by Vercel's ipAddress(request)
 * helper. Its result replaces request.ip; there is deliberately no header
 * fallback. This remains an injectable adapter and does not register a route.
 */
function createIntegrationHttpHandler({
  gateway,
  maxBodyBytes = 16 * 1024,
  resolveTrustedIp
} = {}) {
  if (!gateway || typeof gateway.handle !== "function") {
    throw httpError("http_gateway_required", 500);
  }
  if (!Number.isSafeInteger(maxBodyBytes) || maxBodyBytes < 1024 || maxBodyBytes > 1024 * 1024) {
    throw httpError("http_body_limit_invalid", 500);
  }
  if (resolveTrustedIp !== undefined && typeof resolveTrustedIp !== "function") {
    throw httpError("http_trusted_ip_resolver_invalid", 500);
  }

  return async function integrationHttpHandler(request, response) {
    applyPrivateResponseHeaders(response);
    if (String(request && request.method || "").toUpperCase() !== "POST") {
      return send(response, 405, { ok: false, error: "method_not_allowed" });
    }
    if (!/^application\\/json(?:\\s*;|$)/i.test(readContentType(request))) {
      return send(response, 415, { ok: false, error: "content_type_must_be_json" });
    }

    let body;
    try {
      body = parseJsonBody(request, maxBodyBytes);
    } catch (error) {
      const status = Number.isInteger(error && error.status) ? error.status : 400;
      const code = status === 413 ? "payload_too_large"
        : status === 415 ? "content_type_must_be_json"
        : "invalid_request";
      return send(response, status, { ok: false, error: code });
    }

    // A configured platform resolver is authoritative. If it cannot resolve an
    // address, pass undefined so the HMAC resolver fails closed; never fall back
    // to request.ip or browser-controlled forwarding headers.
    let trustedIp = request.ip;
    if (resolveTrustedIp) {
      try {
        trustedIp = await resolveTrustedIp(request);
      } catch (_) {
        trustedIp = undefined;
      }
    }

    const trustedRequest = {
      method: request.method,
      headers: request.headers || {},
      cookies: request.cookies || {},
      url: request.url || "",
      ip: trustedIp,
      socket: request.socket
    };

    try {
      const result = await gateway.handle({ ...trustedRequest, body });
      if (!result || !Number.isInteger(result.status) || !result.body || typeof result.body !== "object") {
        return send(response, 502, { ok: false, error: "integration_response_invalid" });
      }
      return send(response, result.status, result.body);
    } catch (_) {
      return send(response, 500, { ok: false, error: "integration_internal_error" });
    }
  };
}

module.exports = { createIntegrationHttpHandler };
