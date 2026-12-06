"use strict";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EXTERNAL_SOURCES = new Set(["akademik", "kesiswaan", "sarpras"]);
const SAME_PROJECT_SOURCES = new Set(["tu", "humas"]);

function identityError(code, status = 403) {
  return Object.assign(new Error(code), { code, status });
}

function normalizeSource(value) {
  const source = String(value || "").trim().toLowerCase();
  if (!EXTERNAL_SOURCES.has(source) && !SAME_PROJECT_SOURCES.has(source)) {
    throw identityError("invalid_identity_source", 400);
  }
  return source;
}

function normalizeExternalSubject(value) {
  if (typeof value !== "string") throw identityError("invalid_external_subject", 400);
  const subject = value.trim();
  if (!subject || subject.length > 160 || /[\u0000-\u001f\u007f]/.test(subject)) {
    throw identityError("invalid_external_subject", 400);
  }
  return subject;
}

/**
 * Resolve an external module identity using a previously verified database link.
 *
 * The caller MUST:
 *  - authenticate the source session using that module's own verifier;
 *  - load the exact identity_links row server-side;
 *  - load integration_sources server-side;
 *  - pass no browser-supplied role, email, or display name as identity evidence.
 *
 * This helper intentionally does not query a database or create/link accounts.
 */
function resolveExternalIdentity(input = {}) {
  const source = normalizeSource(input.source);
  if (SAME_PROJECT_SOURCES.has(source)) {
    throw identityError("same_project_identity_requires_supabase_auth");
  }
  const externalSubject = normalizeExternalSubject(input.externalSubject);
  if (input.sourceEnabled !== true) throw identityError("source_disabled", 503);
  if (!Array.isArray(input.links)) throw identityError("identity_registry_unavailable", 503);

  const matches = input.links.filter(row =>
    row && row.source_system === source && row.external_subject === externalSubject
  );
  if (matches.length === 0) throw identityError("identity_link_not_found");
  if (matches.length !== 1) throw identityError("identity_link_ambiguous");

  const link = matches[0];
  if (link.link_status !== "verified") {
    if (link.link_status === "revoked") throw identityError("identity_link_revoked");
    throw identityError("identity_link_not_verified");
  }
  if (typeof link.auth_user_id !== "string" || !UUID_RE.test(link.auth_user_id) ||
      typeof link.verified_by !== "string" || !UUID_RE.test(link.verified_by) ||
      typeof link.verified_at !== "string" || !Number.isFinite(Date.parse(link.verified_at))) {
    throw identityError("identity_link_integrity_error", 503);
  }

  return Object.freeze({
    subject: link.auth_user_id.toLowerCase(),
    authProvider: "supabase",
    sourceSystem: source,
    linkId: typeof link.id === "string" && UUID_RE.test(link.id) ? link.id.toLowerCase() : null
  });
}

/**
 * HUMAS and TU already authenticate against the same Supabase project.
 * The caller must obtain this UUID from a successful server-side /auth/v1/user
 * validation, never from a browser payload or editable user metadata.
 */
function resolveSameProjectIdentity(input = {}) {
  const source = normalizeSource(input.source);
  if (!SAME_PROJECT_SOURCES.has(source)) {
    throw identityError("external_identity_requires_verified_link");
  }
  if (input.authenticated !== true) throw identityError("unauthenticated", 401);
  const userId = typeof input.userId === "string" ? input.userId.toLowerCase() : "";
  if (!UUID_RE.test(userId)) throw identityError("invalid_authenticated_subject", 401);

  return Object.freeze({
    subject: userId,
    authProvider: "supabase",
    sourceSystem: source,
    linkId: null
  });
}

module.exports = {
  resolveExternalIdentity,
  resolveSameProjectIdentity
};
