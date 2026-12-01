/* PINTUKU SARPRASIN — Firestore REST adapter.
 * Server-only. Never expose service-account credentials to browser clients.
 * Requires FIREBASE_PROJECT_ID_SARPRAS, GOOGLE_SERVICE_ACCOUNT_EMAIL,
 * GOOGLE_SERVICE_ACCOUNT_KEY. The service account needs Cloud Datastore access.
 */
"use strict";

const crypto = require("crypto");

let tokenCache = { token: "", expiresAt: 0 };

function config() {
  const projectId = String(process.env.FIREBASE_PROJECT_ID_SARPRAS || "").trim();
  const email = String(process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL || "").trim();
  const privateKey = String(process.env.GOOGLE_SERVICE_ACCOUNT_KEY || "").replace(/\\n/g, "\n");
  if (!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(projectId) || !email || !privateKey) {
    throw Object.assign(new Error("sarpras_firestore_not_configured"), { code: "sarpras_firestore_not_configured" });
  }
  return { projectId, email, privateKey };
}

function base64url(value) {
  return Buffer.from(value).toString("base64url");
}

async function accessToken(c) {
  const now = Math.floor(Date.now() / 1000);
  if (tokenCache.token && tokenCache.expiresAt > now + 60) return tokenCache.token;

  const unsigned = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" })) + "." +
    base64url(JSON.stringify({
      iss: c.email,
      scope: "https://www.googleapis.com/auth/datastore",
      aud: "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600
    }));
  const signer = crypto.createSign("RSA-SHA256");
  signer.update(unsigned);
  signer.end();

  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: unsigned + "." + signer.sign(c.privateKey).toString("base64url")
    }),
    signal: AbortSignal.timeout(10000),
    cache: "no-store"
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || !body.access_token) {
    throw Object.assign(new Error("sarpras_firestore_token_failed"), { code: "sarpras_firestore_token_failed" });
  }
  tokenCache = { token: body.access_token, expiresAt: now + Number(body.expires_in || 3600) };
  return tokenCache.token;
}

function encodeValue(value) {
  if (value === null || value === undefined) return { nullValue: null };
  if (typeof value === "boolean") return { booleanValue: value };
  if (typeof value === "number") {
    return Number.isInteger(value)
      ? { integerValue: String(value) }
      : { doubleValue: value };
  }
  if (Array.isArray(value)) return { arrayValue: { values: value.map(encodeValue) } };
  if (typeof value === "object" && !(value instanceof Date)) {
    return { mapValue: { fields: encodeFields(value) } };
  }
  if (value instanceof Date) return { timestampValue: value.toISOString() };
  return { stringValue: String(value) };
}

function encodeFields(data) {
  const fields = {};
  Object.entries(data || {}).forEach(([key, value]) => {
    if (value !== undefined) fields[key] = encodeValue(value);
  });
  return fields;
}

function decodeValue(value) {
  if (!value || typeof value !== "object") return null;
  if ("nullValue" in value) return null;
  if ("stringValue" in value) return value.stringValue;
  if ("booleanValue" in value) return value.booleanValue;
  if ("integerValue" in value) return Number(value.integerValue);
  if ("doubleValue" in value) return value.doubleValue;
  if ("timestampValue" in value) return value.timestampValue;
  if ("referenceValue" in value) return value.referenceValue;
  if ("arrayValue" in value) return (value.arrayValue.values || []).map(decodeValue);
  if ("mapValue" in value) return decodeFields(value.mapValue.fields || {});
  return null;
}

function decodeFields(fields) {
  return Object.fromEntries(Object.entries(fields || {}).map(([key, value]) => [key, decodeValue(value)]));
}

function documentId(document) {
  return String(document && document.name || "").split("/").pop();
}

function decodeDocument(document) {
  if (!document) return null;
  return {
    id: documentId(document),
    ...decodeFields(document.fields || {}),
    _updateTime: document.updateTime || null
  };
}

async function request(path, options = {}) {
  const c = config();
  const token = await accessToken(c);
  const response = await fetch("https://firestore.googleapis.com/v1/projects/" +
    encodeURIComponent(c.projectId) + "/databases/(default)/documents" + path, {
      ...options,
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
        ...(options.headers || {})
      },
      cache: "no-store",
      signal: AbortSignal.timeout(12000)
    });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const failureStatus = String(body && body.error && body.error.status || "");
    const failureMessage = String(body && body.error && body.error.message || "").toLowerCase();
    const code = response.status === 404 ? "not_found" :
      response.status === 409 || response.status === 412 || failureStatus === "FAILED_PRECONDITION" || failureMessage.includes("precondition") ? "revision_conflict" :
      response.status === 403 ? "firestore_permission_denied" : "firestore_request_failed";
    throw Object.assign(new Error(code), { code, status: response.status, details: body });
  }
  return body;
}

async function getDocument(collection, id) {
  try {
    const data = await request("/" + encodeURIComponent(collection) + "/" + encodeURIComponent(id));
    return decodeDocument(data);
  } catch (error) {
    if (error.code === "not_found") return null;
    throw error;
  }
}

async function listCollection(collection, pageSize = 500) {
  const size = Math.min(Math.max(Number(pageSize) || 500, 1), 1000);
  const rows = [];
  let pageToken = "";
  let pages = 0;
  do {
    const query = new URLSearchParams({ pageSize: String(size) });
    if (pageToken) query.set("pageToken", pageToken);
    const data = await request("/" + encodeURIComponent(collection) + "?" + query.toString());
    rows.push(...(data.documents || []).map(decodeDocument));
    pageToken = data.nextPageToken || "";
    pages += 1;
  } while (pageToken && pages < 20);
  if (pageToken) throw Object.assign(new Error("firestore_collection_too_large"), { code: "firestore_collection_too_large" });
  return rows;
}

async function commit(writes) {
  if (!Array.isArray(writes) || !writes.length || writes.length > 400) {
    throw Object.assign(new Error("invalid_firestore_batch"), { code: "invalid_firestore_batch" });
  }
  return request(":commit", {
    method: "POST",
    body: JSON.stringify({ writes })
  });
}

function createWrite(collection, id, data) {
  return {
    update: {
      name: "projects/" + config().projectId + "/databases/(default)/documents/" +
        collection + "/" + id,
      fields: encodeFields(data)
    },
    currentDocument: { exists: false }
  };
}

function updateWrite(collection, id, data, updateTime) {
  if (!updateTime) throw Object.assign(new Error("missing_revision"), { code: "missing_revision" });
  const fields = encodeFields(data);
  return {
    update: {
      name: "projects/" + config().projectId + "/databases/(default)/documents/" +
        collection + "/" + id,
      fields
    },
    updateMask: { fieldPaths: Object.keys(fields) },
    currentDocument: { updateTime }
  };
}

module.exports = {
  config,
  encodeFields,
  decodeFields,
  decodeDocument,
  getDocument,
  listCollection,
  commit,
  createWrite,
  updateWrite
};
