"use strict";

function fail(code, status = 503) {
  return Object.assign(new Error(code), { code, status });
}

function validateEndpoint(url) {
  if (typeof url !== "string" || !url.trim()) {
    throw fail("rate_limit_upstash_config_invalid", 500);
  }
  let parsed;
  try {
    parsed = new URL(url);
  } catch (_) {
    throw fail("rate_limit_upstash_config_invalid", 500);
  }
  if (parsed.protocol !== "https:" || parsed.username || parsed.password ||
      parsed.search || parsed.hash) {
    throw fail("rate_limit_upstash_config_invalid", 500);
  }
  return parsed.toString().replace(/\/$/, "");
}

/**
 * Create the Redis-compatible eval(script, keys, args) contract over the
 * Upstash Redis REST API. Credentials and fetch are injected by the caller;
 * this module never reads process.env or performs network access at import.
 */
function createUpstashRestEval({ url, token, fetch: fetchImpl } = {}) {
  const endpoint = validateEndpoint(url);
  if (typeof token !== "string" || !token.trim() || /\s/.test(token)) {
    throw fail("rate_limit_upstash_config_invalid", 500);
  }
  if (typeof fetchImpl !== "function") {
    throw fail("rate_limit_upstash_fetch_required", 500);
  }

  return async function evaluate(script, keys = [], args = []) {
    if (typeof script !== "string" || !script.trim() ||
        !Array.isArray(keys) || keys.some(key => typeof key !== "string" || !key) ||
        !Array.isArray(args) || args.some(arg =>
          !["string", "number"].includes(typeof arg) || !Number.isFinite(Number(arg)))) {
      throw fail("rate_limit_upstash_command_invalid", 500);
    }

    const command = ["EVAL", script, String(keys.length), ...keys, ...args.map(String)];
    let response;
    let payload;
    try {
      response = await fetchImpl(endpoint, {
        method: "POST",
        headers: {
          Authorization: "Bearer " + token,
          "Content-Type": "application/json"
        },
        body: JSON.stringify(command)
      });
      if (!response || response.ok !== true || typeof response.json !== "function") {
        throw new Error("invalid_upstash_http_response");
      }
      payload = await response.json();
    } catch (_) {
      throw fail("rate_limit_upstash_unavailable");
    }

    if (!payload || typeof payload !== "object" || Array.isArray(payload) ||
        Object.hasOwn(payload, "error") || !Object.hasOwn(payload, "result")) {
      throw fail("rate_limit_upstash_response_invalid");
    }
    return payload.result;
  };
}

module.exports = { createUpstashRestEval };
