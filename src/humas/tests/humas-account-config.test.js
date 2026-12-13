"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const handler = require("../../server/api/humas-account.js");

async function invoke({ method = "GET", op = "config", env = {}, token = null } = {}) {
  const originalFetch = global.fetch;
  const keys = ["SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SECRET_KEY", "SUPABASE_SERVICE_ROLE_KEY"];
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  for (const key of keys) delete process.env[key];
  Object.assign(process.env, {
    SUPABASE_URL: "https://pintuku-test.supabase.co",
    SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
    ...env
  });

  const calls = [];
  global.fetch = async (url, options = {}) => {
    calls.push({ url: String(url), options });
    const payload = String(url).includes("/rest/v1/external_profiles") ? [] : { id: "11111111-1111-4111-8111-111111111111" };
    return new Response(JSON.stringify(payload), { status: 200 });
  };

  const req = {
    method,
    query: { op },
    headers: token ? { authorization: "Bearer " + token } : {},
    body: {}
  };
  const res = {
    statusCode: 200,
    headers: {},
    payload: null,
    status(code) { this.statusCode = code; return this; },
    setHeader(key, value) { this.headers[key] = value; },
    json(value) { this.payload = value; return this; }
  };

  try {
    await handler(req, res);
    return { status: res.statusCode, headers: res.headers, payload: res.payload, calls };
  } finally {
    global.fetch = originalFetch;
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
}

test("public config works without a server secret key", async () => {
  const result = await invoke();
  assert.equal(result.status, 200);
  assert.deepEqual(Object.keys(result.payload.data).sort(), ["publishableKey", "supabaseUrl"]);
  assert.equal(JSON.stringify(result.payload).includes("secret"), false);
  assert.equal(result.calls.length, 0);
});

test("public config rejects non-GET methods without requiring admin credentials", async () => {
  const result = await invoke({ method: "POST" });
  assert.equal(result.status, 405);
  assert.equal(result.headers.Allow, "GET");
  assert.equal(result.calls.length, 0);
});

test("public config remains unavailable when the publishable key is missing", async () => {
  const result = await invoke({ env: { SUPABASE_PUBLISHABLE_KEY: "" } });
  assert.equal(result.status, 503);
  assert.equal(result.payload.error, "public_configuration_missing");
});

test("private profile operations still require server admin credentials", async () => {
  const result = await invoke({ op: "profile", token: "user-access-token" });
  assert.equal(result.status, 503);
  assert.equal(result.payload.error, "server_configuration_missing");
  assert.equal(result.calls.length, 0);
});

test("private profile operations remain available when server admin credentials exist", async () => {
  const result = await invoke({
    op: "profile",
    token: "user-access-token",
    env: { SUPABASE_SECRET_KEY: "sb_secret_test" }
  });
  assert.equal(result.status, 200);
  assert.equal(result.calls.length, 2);
  assert.match(result.calls[0].url, /\/auth\/v1\/user$/);
  assert.match(result.calls[1].url, /\/rest\/v1\/external_profiles/);
});
