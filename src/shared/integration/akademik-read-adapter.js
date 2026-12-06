"use strict";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PUBLIC_FIELDS = Object.freeze(["judul", "isi", "tanggal", "prioritas"]);

function adapterError(code, status = 403) {
  return Object.assign(new Error(code), { code, status });
}

/**
 * Plan for the one Akademik endpoint intentionally published for portal use.
 * The caller must authenticate the Supabase principal before invoking this
 * helper. The source endpoint itself filters rows to Aktif="Y".
 *
 * This is a policy plan, not a fetcher or HTTP route.
 */
function createAkademikReadPlan(input = {}) {
  if (String(input.method || "").toUpperCase() !== "GET") {
    throw adapterError("read_only_method_required", 405);
  }

  const identity = input.identity;
  if (!identity || identity.authProvider !== "supabase" ||
      typeof identity.subject !== "string" || !UUID_RE.test(identity.subject)) {
    throw adapterError("authenticated_portal_identity_required", 401);
  }

  const operation = String(input.operation || "").trim().toLowerCase();
  if (operation !== "announcements") {
    throw adapterError("akademik_operation_not_allowed", 400);
  }

  return Object.freeze({
    source: "akademik",
    operation,
    method: "GET",
    actor: Object.freeze({
      subject: identity.subject.toLowerCase(),
      authProvider: "supabase"
    }),
    scope: Object.freeze({ type: "published_announcements" }),
    fields: PUBLIC_FIELDS,
    readOnly: true,
    cacheControl: "no-store"
  });
}

module.exports = { PUBLIC_FIELDS, createAkademikReadPlan };
