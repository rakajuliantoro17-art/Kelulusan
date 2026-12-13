"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "../../..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");

test("external account page is built and routed through PINTUKU", () => {
  const build = read("src/tools/build.js");
  const routes = JSON.parse(read("vercel.json"));
  const html = read("src/pintuku/dashboard/humas-account.html");
  const apiShim = read("api/humas-account.js");
  assert.match(build, /src\/pintuku\/dashboard\/humas-account\.html/);
  assert.match(build, /src\/pintuku\/assets\/js\/humas-account\.js/);
  assert.match(build, /src\/pintuku\/assets\/css\/humas-account\.css/);
  assert.ok(routes.rewrites.some(route => route.source === "/humas/akun" && route.destination === "/src/pintuku/dashboard/humas-account.html"));
  assert.ok(routes.rewrites.some(route => route.source === "/api/humas-account" && route.destination === "/api/humas-account.js"));
  assert.match(apiShim, /src\/server\/api\/humas-account\.js/);
  assert.match(html, /portal-settings\.js/);
  assert.match(html, /portal-settings\.css/);
});

test("HUMAS portal exposes external account onboarding", () => {
  const page = read("src/pintuku/dashboard/humas.html");
  assert.match(page, /href="\/humas\/akun"/);
  assert.match(page, /Akun Alumni &amp; Mitra|Akun Alumni & Mitra/);
});

test("account browser script parses and validates one-time OAuth state before PKCE exchange", () => {
  const script = read("src/pintuku/assets/js/humas-account.js");
  assert.doesNotThrow(() => new vm.Script(script));
  assert.match(script, /pintuku_oauth_state/);
  assert.match(script, /redirect\.searchParams\.set\("oauth_state", state\)/);
  assert.match(script, /returnedState = url\.searchParams\.get\("oauth_state"\)/);
  assert.match(script, /expectedState !== returnedState/);
  const consume = script.indexOf("clearOAuthAttempt();", script.indexOf("async function handleCallback"));
  const exchange = script.indexOf('authFetch("token?grant_type=pkce"');
  assert.ok(consume >= 0 && exchange > consume, "one-time state must be consumed before code exchange");
});

test("account browser script refreshes expired sessions and attempts provider logout", () => {
  const script = read("src/pintuku/assets/js/humas-account.js");
  assert.match(script, /token\?grant_type=refresh_token/);
  assert.match(script, /if \(r\.status === 401 && allowRefresh/);
  assert.match(script, /authFetch\("logout", undefined, "POST", token\)/);
  assert.match(script, /sessionStorage\.removeItem\(keys\.refresh\)/);
});

test("account UI includes explicit consent and approved/pending/rejected messaging", () => {
  const html = read("src/pintuku/dashboard/humas-account.html");
  const script = read("src/pintuku/assets/js/humas-account.js");
  const css = read("src/pintuku/assets/css/humas-account.css");
  assert.match(html, /name="consent_terms"/);
  assert.match(script, /access_status/);
  assert.match(script, /tidak memberikan peran internal PINTUKU/);
  assert.match(css, /html\[data-theme="light"\]/);
});
