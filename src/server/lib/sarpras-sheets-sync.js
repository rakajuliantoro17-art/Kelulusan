"use strict";

/* Downstream, retry-safe Google Sheets journal writer for SARPRASIN. */
const crypto = require("crypto");

let cached = { token: "", expiresAt: 0 };

function config() {
  const sheetId = String(process.env.GOOGLE_SHEET_ID_SARPRAS || "").trim();
  const email = String(process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL || "").trim();
  const privateKey = String(process.env.GOOGLE_SERVICE_ACCOUNT_KEY || "").replace(/\\n/g, "\n");
  if (!sheetId || !email || !privateKey) {
    throw Object.assign(new Error("sarpras_sheets_sync_not_configured"), { code: "sarpras_sheets_sync_not_configured" });
  }
  return { sheetId, email, privateKey };
}

function b64(value) {
  return Buffer.from(value).toString("base64url");
}

async function accessToken(c) {
  const now = Math.floor(Date.now() / 1000);
  if (cached.token && cached.expiresAt > now + 60) return cached.token;
  const unsigned = b64(JSON.stringify({ alg: "RS256", typ: "JWT" })) + "." +
    b64(JSON.stringify({
      iss: c.email,
      scope: "https://www.googleapis.com/auth/spreadsheets",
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
    cache: "no-store",
    signal: AbortSignal.timeout(10000)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.access_token) {
    throw Object.assign(new Error("sarpras_sheets_token_failed"), { code: "sarpras_sheets_token_failed" });
  }
  cached = { token: data.access_token, expiresAt: now + Number(data.expires_in || 3600) };
  return cached.token;
}

async function sheetsRequest(path, options = {}) {
  const c = config();
  const token = await accessToken(c);
  const response = await fetch("https://sheets.googleapis.com/v4/spreadsheets/" +
    encodeURIComponent(c.sheetId) + path, {
      ...options,
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
        ...(options.headers || {})
      },
      cache: "no-store",
      signal: AbortSignal.timeout(12000)
    });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw Object.assign(new Error("sarpras_sheets_write_failed"), {
      code: "sarpras_sheets_write_failed",
      status: response.status,
      reason: safeToken(data && data.error && data.error.status)
    });
  }
  return data;
}

function safeToken(v) {
  return /^[A-Z][A-Z0-9_]{2,60}$/.test(String(v || "")) ? String(v) : "";
}

async function ensureSheet(title, headers) {
  const info = await sheetsRequest("?fields=sheets.properties.title");
  const exists = (info.sheets || []).some(sheet => sheet.properties && sheet.properties.title === title);
  if (!exists) {
    await sheetsRequest(":batchUpdate", {
      method: "POST",
      body: JSON.stringify({ requests: [{ addSheet: { properties: { title } } }] })
    });
  }
  const range = encodeURIComponent(title + "!A1");
  const current = await sheetsRequest("/values/" + range);
  if (!Array.isArray(current.values) || !current.values.length) {
    await sheetsRequest("/values/" + range + "?valueInputOption=RAW", {
      method: "PUT",
      body: JSON.stringify({ values: [headers] })
    });
  }
}

async function existingEventIds(title) {
  const range = encodeURIComponent(title + "!A:A");
  const data = await sheetsRequest("/values/" + range);
  return new Set((data.values || []).slice(1).map(row => String(row[0] || "")));
}

async function appendRows(title, rows) {
  if (!rows.length) return;
  const range = encodeURIComponent(title + "!A1");
  await sheetsRequest("/values/" + range + ":append?valueInputOption=RAW&insertDataOption=INSERT_ROWS", {
    method: "POST",
    body: JSON.stringify({ values: rows })
  });
}

module.exports = { config, ensureSheet, existingEventIds, appendRows };
