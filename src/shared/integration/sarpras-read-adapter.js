"use strict";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PUBLIC_FIELDS = Object.freeze([
  "aset", "ruangan", "baik", "perluPerbaikan", "rusakBerat",
  "belumDinilai", "perluPenanganan", "indeksKesehatan", "tiketTerbuka", "updatedAt"
]);

function adapterError(code, status = 403) {
  return Object.assign(new Error(code), { code, status });
}

function createSarprasReadPlan(input = {}) {
  if (String(input.method || "").toUpperCase() !== "GET") {
    throw adapterError("read_only_method_required", 405);
  }
  const identity = input.identity;
  if (!identity || identity.authProvider !== "supabase" ||
      typeof identity.subject !== "string" || !UUID_RE.test(identity.subject)) {
    throw adapterError("authenticated_portal_identity_required", 401);
  }
  const operation = String(input.operation || "").trim().toLowerCase();
  if (operation !== "public-summary") {
    throw adapterError("sarpras_operation_not_allowed", 400);
  }
  return Object.freeze({
    source: "sarpras",
    operation,
    method: "GET",
    actor: Object.freeze({ subject: identity.subject.toLowerCase(), authProvider: "supabase" }),
    scope: Object.freeze({ type: "published_public_aggregate" }),
    fields: PUBLIC_FIELDS,
    readOnly: true,
    cacheControl: "no-store"
  });
}

/**
 * Strip Firestore metadata and any unexpected fields before a gateway returns
 * the published aggregate. This does not fetch data or validate publication.
 */
function sanitizeSarprasPublicSummary(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw adapterError("sarpras_public_summary_invalid", 502);
  }
  const output = {};
  for (const key of PUBLIC_FIELDS) {
    if (key === "updatedAt") {
      const value = input[key];
      if (typeof value !== "string" || !Number.isFinite(Date.parse(value))) {
        throw adapterError("sarpras_public_summary_invalid", 502);
      }
      output.updatedAt = value;
      continue;
    }
    const value = input[key];
    if (key === "indeksKesehatan" && value === null) {
      output[key] = null;
      continue;
    }
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
      throw adapterError("sarpras_public_summary_invalid", 502);
    }
    if (key === "indeksKesehatan" && value > 100) {
      throw adapterError("sarpras_public_summary_invalid", 502);
    }
    output[key] = value;
  }
  return Object.freeze(output);
}

module.exports = { PUBLIC_FIELDS, createSarprasReadPlan, sanitizeSarprasPublicSummary };
