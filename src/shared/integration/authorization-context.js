"use strict";

const { resolveExternalIdentity } = require("./identity-resolver");
const { READ_POLICIES: KESISWAAN_POLICIES } = require("./kesiswaan-read-adapter");
const { TU_ACCESS_ROLES } = require("./tu-read-adapter");
const { READ_ROLES: HUMAS_READ_ROLES } = require("./humas-read-adapter");

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SOURCES = new Set(["kesiswaan", "tu", "humas"]);
const KESISWAAN_ROLES = new Set(Object.values(KESISWAAN_POLICIES).flatMap(policy => policy.roles));

function fail(code, status = 503) {
  return Object.assign(new Error(code), { code, status });
}

function activeRoleCodes(rows, allowed, userId) {
  if (!Array.isArray(rows)) throw fail("source_roles_unavailable");
  return Object.freeze([...new Set(rows.filter(row =>
    row &&
    typeof row.user_id === "string" &&
    row.user_id.toLowerCase() === userId &&
    row.is_active === true &&
    row.revoked_at === null &&
    allowed.includes(row.role_code)
  ).map(row => row.role_code))]);
}

function projectVerifiedLink(link) {
  return Object.freeze({
    id: link.id,
    source_system: link.source_system,
    external_subject: link.external_subject,
    auth_user_id: link.auth_user_id,
    link_status: link.link_status,
    verified_by: link.verified_by,
    verified_at: link.verified_at
  });
}

function projectKesiswaanAccount(account, externalSubject) {
  if (!account || account.username !== externalSubject ||
      account.aktif !== true || !Array.isArray(account.roles)) {
    throw fail("kesiswaan_account_unavailable", 403);
  }

  const roles = Object.freeze([...new Set(account.roles
    .filter(role => typeof role === "string")
    .map(role => role.trim().toLowerCase())
    .filter(role => KESISWAAN_ROLES.has(role))) ]);

  const rawClasses = account.classes === undefined ? [] : account.classes;
  if (!Array.isArray(rawClasses) || rawClasses.length > 100 ||
      rawClasses.some(value => typeof value !== "string" || value.length > 40 ||
        /[\u0000-\u001f\u007f]/.test(value))) {
    throw fail("kesiswaan_account_unavailable", 403);
  }
  const kelas = Object.freeze([...new Set(rawClasses
    .map(value => value.trim().toUpperCase())
    .filter(Boolean))]);

  return Object.freeze({
    sourceAccount: Object.freeze({
      username: externalSubject,
      aktif: true,
      kelas
    }),
    roles
  });
}

/**
 * Server-only authorization context loader. Every reader must query trusted
 * stores using the already authenticated Supabase subject; no request body,
 * user metadata, email, or browser-selected role/scope is used as authority.
 * Role readers must return user_id with each row so ownership is checked here too.
 * Returned contexts are minimized to fields consumed by the read adapters.
 */
function createAuthorizationContextLoader(deps = {}) {
  const required = [
    "loadSourceConfig",
    "loadIdentityLinks",
    "loadKesiswaanAccount",
    "loadTuRoles",
    "loadHumasRoles"
  ];
  if (required.some(key => typeof deps[key] !== "function")) {
    throw fail("authorization_dependencies_incomplete", 500);
  }

  return async function loadAuthorizationContext({ source, principal } = {}) {
    const userId = String(principal && principal.userId || "").toLowerCase();
    if (!UUID_RE.test(userId)) throw fail("invalid_authenticated_subject", 401);
    if (!SOURCES.has(source)) throw fail("invalid_source", 400);

    const config = await deps.loadSourceConfig(source);
    if (!config || config.enabled !== true) {
      return Object.freeze({ sourceEnabled: false });
    }

    if (source === "tu") {
      const rows = await deps.loadTuRoles({ userId });
      const sourceRoles = activeRoleCodes(rows, TU_ACCESS_ROLES, userId);
      if (!sourceRoles.length) throw fail("source_role_not_allowed", 403);
      return Object.freeze({ sourceEnabled: true, sourceRoles });
    }

    if (source === "humas") {
      const rows = await deps.loadHumasRoles({ userId });
      const sourceRoles = activeRoleCodes(rows, HUMAS_READ_ROLES, userId);
      if (!sourceRoles.length) throw fail("source_role_not_allowed", 403);
      return Object.freeze({ sourceEnabled: true, sourceRoles });
    }

    const links = await deps.loadIdentityLinks({ source: "kesiswaan", userId });
    if (!Array.isArray(links)) throw fail("identity_registry_unavailable");
    const verified = links.filter(row =>
      row &&
      row.source_system === "kesiswaan" &&
      String(row.auth_user_id || "").toLowerCase() === userId &&
      row.link_status === "verified"
    );
    if (verified.length !== 1) {
      throw fail(verified.length ? "identity_link_ambiguous" : "identity_link_not_found", 403);
    }

    const link = verified[0];
    const externalSubject = String(link.external_subject || "").trim();
    const identity = resolveExternalIdentity({
      source: "kesiswaan",
      externalSubject,
      sourceEnabled: true,
      links: [link]
    });
    if (!identity.linkId) throw fail("identity_link_integrity_error");

    const account = await deps.loadKesiswaanAccount({ externalSubject });
    const projected = projectKesiswaanAccount(account, externalSubject);
    const safeLink = projectVerifiedLink(link);

    return Object.freeze({
      sourceEnabled: true,
      externalSubject,
      links: Object.freeze([safeLink]),
      sourceAccount: projected.sourceAccount,
      roles: projected.roles
    });
  };
}

module.exports = { createAuthorizationContextLoader };
