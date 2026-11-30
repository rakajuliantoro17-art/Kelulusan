"use strict";

const assert = require("node:assert/strict");
const { generateKeyPairSync } = require("node:crypto");
const test = require("node:test");

const handler = require("./sarpras-auth.js");

function response() {
  return {
    statusCode: 200,
    headers: {},
    setHeader(name, value) { this.headers[name] = value; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; }
  };
}

async function request(req) {
  const res = response();
  await handler(req, res);
  return res;
}

test("Sarpras protects inventory and exposes only safe catalog fields", async () => {
  const previous = {
    sheet: process.env.GOOGLE_SHEET_ID_SARPRAS,
    email: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
    key: process.env.GOOGLE_SERVICE_ACCOUNT_KEY,
    secret: process.env.SARPRAS_SESSION_SECRET,
    fetch: global.fetch
  };
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  process.env.GOOGLE_SHEET_ID_SARPRAS = "test-sheet";
  process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL = "sarpras-test@example.invalid";
  process.env.GOOGLE_SERVICE_ACCOUNT_KEY = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
  process.env.SARPRAS_SESSION_SECRET = "sarpras-test-session-secret";

  global.fetch = async (url) => {
    const address = String(url);
    if (address.includes("oauth2.googleapis.com/token")) {
      return { ok: true, json: async () => ({ access_token: "test-google-token", expires_in: 3600 }) };
    }
    if (address.includes("/values/Pengguna!A%3AG")) {
      return {
        ok: true,
        json: async () => ({
          values: [
            ["Username", "Nama", "Password", "Status", "Peran"],
            ["admin-test", "Admin Test", "admin-pass", "aktif", "Admin Sarpras"],
            ["student-test", "Student Test", "student-pass", "aktif", "Siswa"]
          ]
        })
      };
    }
    if (address.includes("/values/Aset!A%3AO")) {
      return {
        ok: true,
        json: async () => ({
          values: [
            ["Kode Aset", "Nama Barang", "Jenis Barang", "Jumlah", "Kondisi", "Kode_Ruang", "Nilai", "Nomor Seri", "Status"],
            ["A-001", "Laptop Lab", "Perangkat TIK", 4, "Baik", "LAB-1", 12000000, "SERIAL-PRIVATE", "Aktif"]
          ]
        })
      };
    }
    if (address.includes("/values/Ruangan!A%3AE")) {
      return {
        ok: true,
        json: async () => ({
          values: [
            ["Kode_Ruang", "Nama_Ruangan", "Gedung", "Lantai", "Kapasitas"],
            ["LAB-1", "Laboratorium Komputer", "Gedung A", 2, 32]
          ]
        })
      };
    }
    throw new Error("Unexpected mocked fetch URL: " + address);
  };

  try {
    const login = async (username, password) => {
      const result = await request({
        method: "POST",
        query: {},
        headers: {},
        socket: { remoteAddress: "127.0.0.1" },
        body: { action: "login", username, password }
      });
      assert.equal(result.statusCode, 200);
      assert.equal(result.body.success, true);
      return result.body.session.token;
    };

    const adminToken = await login("admin-test", "admin-pass");
    const studentToken = await login("student-test", "student-pass");

    const denied = await request({
      method: "GET",
      query: { op: "catalog" },
      headers: {}
    });
    assert.equal(denied.statusCode, 401);

    const studentAssets = await request({
      method: "GET",
      query: { op: "assets", limit: "1000" },
      headers: { authorization: "Bearer " + studentToken }
    });
    assert.equal(studentAssets.statusCode, 403);

    const adminAssets = await request({
      method: "GET",
      query: { op: "assets", limit: "1000" },
      headers: { authorization: "Bearer " + adminToken }
    });
    assert.equal(adminAssets.statusCode, 200);
    assert.equal(adminAssets.body.items.length, 1);
    assert.equal(adminAssets.body.items[0]["Nomor Seri"], "SERIAL-PRIVATE");

    const catalog = await request({
      method: "GET",
      query: { op: "catalog" },
      headers: { authorization: "Bearer " + studentToken }
    });
    assert.equal(catalog.statusCode, 200);
    assert.equal(catalog.body.rooms[0].name, "Laboratorium Komputer");
    assert.deepEqual(catalog.body.assets[0], {
      name: "Laptop Lab",
      category: "Perangkat TIK",
      quantity: 4,
      condition: "Baik",
      roomCode: "LAB-1",
      roomName: "Laboratorium Komputer"
    });
    assert.equal(JSON.stringify(catalog.body).includes("SERIAL-PRIVATE"), false);
    assert.equal(JSON.stringify(catalog.body).includes("12000000"), false);

    const writeAttempt = await request({
      method: "POST",
      query: { op: "catalog" },
      headers: { authorization: "Bearer " + adminToken },
      body: { action: "createAsset" }
    });
    assert.equal(writeAttempt.statusCode, 400);
    assert.equal(writeAttempt.body.code, "invalid_action");
  } finally {
    global.fetch = previous.fetch;
    if (previous.sheet === undefined) delete process.env.GOOGLE_SHEET_ID_SARPRAS;
    else process.env.GOOGLE_SHEET_ID_SARPRAS = previous.sheet;
    if (previous.email === undefined) delete process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
    else process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL = previous.email;
    if (previous.key === undefined) delete process.env.GOOGLE_SERVICE_ACCOUNT_KEY;
    else process.env.GOOGLE_SERVICE_ACCOUNT_KEY = previous.key;
    if (previous.secret === undefined) delete process.env.SARPRAS_SESSION_SECRET;
    else process.env.SARPRAS_SESSION_SECRET = previous.secret;
  }
});
