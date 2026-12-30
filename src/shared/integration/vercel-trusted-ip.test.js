"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createVercelTrustedIpResolver } = require("./vercel-trusted-ip");

test("requires the official Vercel ipAddress helper to be injected", () => {
  assert.throws(() => createVercelTrustedIpResolver(), {
    code: "vercel_ip_address_helper_required"
  });
});

test("passes the original request to ipAddress and returns a valid IP", async () => {
  const request = { headers: { "x-real-ip": "203.0.113.7" } };
  let received;
  const resolve = createVercelTrustedIpResolver({
    ipAddress: input => { received = input; return " 203.0.113.7 "; }
  });
  assert.equal(await resolve(request), "203.0.113.7");
  assert.equal(received, request);
});

test("returns undefined for absent, malformed, or unavailable platform IP", async () => {
  const values = [undefined, "", "not-an-ip", "198.51.100.1, 203.0.113.1"];
  for (const value of values) {
    const resolve = createVercelTrustedIpResolver({ ipAddress: () => value });
    assert.equal(await resolve({}), undefined);
  }
  const throwing = createVercelTrustedIpResolver({
    ipAddress: () => { throw new Error("private platform detail"); }
  });
  assert.equal(await throwing({}), undefined);
});

test("does not inspect or fall back to request forwarding headers", async () => {
  const resolve = createVercelTrustedIpResolver({ ipAddress: () => undefined });
  const request = { ip: "203.0.113.99", headers: {
    "x-forwarded-for": "198.51.100.8",
    "x-real-ip": "198.51.100.9"
  } };
  assert.equal(await resolve(request), undefined);
});
