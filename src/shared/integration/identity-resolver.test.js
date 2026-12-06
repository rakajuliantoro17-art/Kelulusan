"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { resolveExternalIdentity, resolveSameProjectIdentity } = require("./identity-resolver");

const authUserId = "9c859d0b-c7bd-4f49-9a44-6f19c6a4e9ad";
const verifierId = "4b859d0b-c7bd-4f49-9a44-6f19c6a4e9ad";
const linkId = "8b859d0b-c7bd-4f49-9a44-6f19c6a4e9ad";
const link = {
  id: linkId,
  source_system: "kesiswaan",
  external_subject: "staff:rk-001",
  auth_user_id: authUserId,
  link_status: "verified",
  verified_by: verifierId,
  verified_at: "2026-12-01T08:00:00.000Z"
};

test("resolves only an exact, verified external identity link", () => {
  const actor = resolveExternalIdentity({
    source: "kesiswaan", externalSubject: "staff:rk-001", sourceEnabled: true, links: [link]
  });
  assert.deepEqual(actor, {
    subject: authUserId,
    authProvider: "supabase",
    sourceSystem: "kesiswaan",
    linkId
  });
  assert.equal(Object.isFrozen(actor), true);
});

test("denies external source unless its registry flag is enabled", () => {
  assert.throws(() => resolveExternalIdentity({
    source: "kesiswaan", externalSubject: "staff:rk-001", sourceEnabled: false, links: [link]
  }), { code: "source_disabled", status: 503 });
});

test("denies missing registry and missing links", () => {
  assert.throws(() => resolveExternalIdentity({
    source: "kesiswaan", externalSubject: "staff:rk-001", sourceEnabled: true
  }), { code: "identity_registry_unavailable" });
  assert.throws(() => resolveExternalIdentity({
    source: "kesiswaan", externalSubject: "staff:rk-001", sourceEnabled: true, links: []
  }), { code: "identity_link_not_found" });
});

test("denies pending and revoked identity links", () => {
  assert.throws(() => resolveExternalIdentity({
    source: "kesiswaan", externalSubject: "staff:rk-001", sourceEnabled: true,
    links: [{ ...link, link_status: "pending", verified_by: null, verified_at: null }]
  }), { code: "identity_link_not_verified" });
  assert.throws(() => resolveExternalIdentity({
    source: "kesiswaan", externalSubject: "staff:rk-001", sourceEnabled: true,
    links: [{ ...link, link_status: "revoked" }]
  }), { code: "identity_link_revoked" });
});

test("denies duplicate external subject mappings", () => {
  assert.throws(() => resolveExternalIdentity({
    source: "kesiswaan", externalSubject: "staff:rk-001", sourceEnabled: true, links: [link, link]
  }), { code: "identity_link_ambiguous" });
});

test("does not match identities by email, display name, or another source", () => {
  assert.throws(() => resolveExternalIdentity({
    source: "kesiswaan", externalSubject: "someone@example.sch.id", sourceEnabled: true,
    links: [{ ...link, external_subject: "staff:rk-001" }]
  }), { code: "identity_link_not_found" });
  assert.throws(() => resolveExternalIdentity({
    source: "akademik", externalSubject: "staff:rk-001", sourceEnabled: true, links: [link]
  }), { code: "identity_link_not_found" });
});

test("denies malformed verified-link metadata", () => {
  assert.throws(() => resolveExternalIdentity({
    source: "kesiswaan", externalSubject: "staff:rk-001", sourceEnabled: true,
    links: [{ ...link, auth_user_id: "not-a-uuid" }]
  }), { code: "identity_link_integrity_error" });
  assert.throws(() => resolveExternalIdentity({
    source: "kesiswaan", externalSubject: "staff:rk-001", sourceEnabled: true,
    links: [{ ...link, verified_at: "invalid" }]
  }), { code: "identity_link_integrity_error" });
});

test("does not allow same-project modules to bypass Supabase Auth", () => {
  assert.throws(() => resolveExternalIdentity({
    source: "tu", externalSubject: "anything", sourceEnabled: true, links: [link]
  }), { code: "same_project_identity_requires_supabase_auth" });
  assert.throws(() => resolveSameProjectIdentity({
    source: "humas", userId: authUserId, authenticated: false
  }), { code: "unauthenticated" });
});

test("accepts validated Supabase Auth UUID for TU and HUMAS only", () => {
  for (const source of ["tu", "humas"]) {
    const actor = resolveSameProjectIdentity({ source, userId: authUserId, authenticated: true });
    assert.equal(actor.subject, authUserId);
    assert.equal(actor.authProvider, "supabase");
    assert.equal(actor.sourceSystem, source);
  }
  assert.throws(() => resolveSameProjectIdentity({
    source: "kesiswaan", userId: authUserId, authenticated: true
  }), { code: "external_identity_requires_verified_link" });
});

test("rejects malformed external subjects and unknown sources", () => {
  assert.throws(() => resolveExternalIdentity({
    source: "kesiswaan", externalSubject: " ", sourceEnabled: true, links: []
  }), { code: "invalid_external_subject" });
  assert.throws(() => resolveExternalIdentity({
    source: "unknown", externalSubject: "staff:1", sourceEnabled: true, links: []
  }), { code: "invalid_identity_source" });
});
