"use strict";

/* Read-only importer for the existing SARPRAS Google Sheets master tabs. */
const crypto = require("crypto");
let cached = { token: "", expiresAt: 0 };

function config() {
  const sheetId = String(process.env.GOOGLE_SHEET_ID_SARPRAS || "").trim();
  const email = String(process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL || "").trim();
  const privateKey = String(process.env.GOOGLE_SERVICE_ACCOUNT_KEY || "").replace(/\\n/g, "\n");
  if (!sheetId || !email || !privateKey) {
    throw Object.assign(new Error("sarpras_sheets_read_not_configured"), { code: "sarpras_sheets_read_not_configured" });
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
      scope: "https://www.googleapis.com/auth/spreadsheets.readonly",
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
    throw Object.assign(new Error("sarpras_sheets_read_token_failed"), { code: "sarpras_sheets_read_token_failed" });
  }
  cached = { token: data.access_token, expiresAt: now + Number(data.expires_in || 3600) };
  return cached.token;
}

async function readTab(tab, range) {
  const c = config();
  const token = await accessToken(c);
  const response = await fetch("https://sheets.googleapis.com/v4/spreadsheets/" +
    encodeURIComponent(c.sheetId) + "/values/" + encodeURIComponent(tab + "!" + range) +
    "?valueRenderOption=UNFORMATTED_VALUE", {
      headers: { Authorization: "Bearer " + token },
      cache: "no-store",
      signal: AbortSignal.timeout(12000)
    });
  if (!response.ok) {
    throw Object.assign(new Error("sarpras_tab_unavailable_" + tab), {
      code: "sarpras_tab_unavailable",
      status: response.status
    });
  }
  const data = await response.json();
  const rows = Array.isArray(data.values) ? data.values : [];
  if (!rows.length) return [];
  const headers = rows[0].map(value => String(value || "").trim());
  return rows.slice(1).map(row => {
    const record = {};
    headers.forEach((header, index) => {
      if (header) record[header] = row[index] === undefined ? "" : row[index];
    });
    return record;
  }).filter(record => Object.values(record).some(value => String(value).trim() !== ""));
}

module.exports = { readTab };
