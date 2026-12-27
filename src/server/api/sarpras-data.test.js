const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");

const firestore = require("../lib/sarpras-firestore");
const handler = require("./sarpras-data");

const { privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
process.env.FIREBASE_PROJECT_ID_SARPRAS = "smansasoo-sarprasin";
process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL = "sarpras-test@example.iam.gserviceaccount.com";
process.env.GOOGLE_SERVICE_ACCOUNT_KEY = privateKey.export({ type: "pkcs8", format: "pem" });
process.env.SARPRAS_SESSION_SECRET = "test-only-session-secret-that-is-long-enough";

function response(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async json() { return body; }
  };
}

function session(role, rooms = []) {
  const payload = Buffer.from(JSON.stringify({
    u: "tester", n: "Test User", r: role, rooms,
    iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 3600
  })).toString("base64url");
  const signature = crypto.createHmac("sha256", process.env.SARPRAS_SESSION_SECRET).update(payload).digest("base64url");
  return "Bearer " + payload + "." + signature;
}

function mockRes() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    setHeader(key, value) { this.headers[key] = value; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; }
  };
}

function roomDocument(code) {
  return {
    name: "projects/smansasoo-sarprasin/databases/(default)/documents/rooms/" + code,
    fields: {
      id: { stringValue: code },
      kodeRuang: { stringValue: code },
      namaRuang: { stringValue: "Ruang " + code }
    },
    updateTime: "2026-12-01T00:00:00.000Z"
  };
}

function assetDocument() {
  return {
    name: "projects/smansasoo-sarprasin/databases/(default)/documents/assets/asset-1",
    fields: {
      id: { stringValue: "asset-1" },
      namaBarang: { stringValue: "Meja siswa" },
      kodeBarang: { stringValue: "R1-001" },
      kategori: { stringValue: "Perabot" },
      kodeRuang: { stringValue: "R1" },
      trackingMode: { stringValue: "group" },
      jumlah: { integerValue: "10" },
      kondisi: { stringValue: "BAIK" },
      revision: { integerValue: "2" }
    },
    updateTime: "2026-12-01T00:00:00.000Z"
  };
}

test("Firestore value encoder/decoder round-trips supported data", () => {
  const value = {
    text: "SARPRASIN",
    count: 12,
    price: 1250.5,
    active: true,
    empty: null,
    tags: ["aset", "ruang"],
    nested: { code: "R1", enabled: false }
  };
  assert.deepEqual(firestore.decodeFields(firestore.encodeFields(value)), value);
});

test("Firestore update writes require optimistic-concurrency revision", () => {
  process.env.FIREBASE_PROJECT_ID_SARPRAS = "smansasoo-sarprasin";
  assert.throws(() => firestore.updateWrite("assets", "a1", { revision: 2 }, ""), /missing_revision/);
  const write = firestore.updateWrite("assets", "a1", { revision: 2 }, "2026-12-01T00:00:00.000Z");
  assert.equal(write.currentDocument.updateTime, "2026-12-01T00:00:00.000Z");
  assert.deepEqual(write.updateMask.fieldPaths, ["revision"]);
});

test("asset creation is an atomic, append-only Firestore commit", async () => {
  const originalFetch = global.fetch;
  let committed = null;
  global.fetch = async (url, options = {}) => {
    if (String(url).includes("oauth2.googleapis.com/token")) return response(200, { access_token: "test-token", expires_in: 3600 });
    if (String(url).includes("/documents/rooms?")) return response(200, { documents: [roomDocument("R1")] });
    if (String(url).includes("/documents/assets?")) return response(200, { documents: [] });
    if (String(url).includes("/documents/idempotency/")) return response(404, { error: { status: "NOT_FOUND" } });
    if (String(url).includes("/documents:commit")) {
      committed = JSON.parse(options.body);
      return response(200, { writeResults: [] });
    }
    throw new Error("Unexpected test fetch: " + url);
  };
  try {
    const res = mockRes();
    await handler({
      method: "POST",
      headers: { authorization: session("staff_sarpras"), "idempotency-key": "test-create-asset-001" },
      body: {
        action: "createAsset",
        asset: {
          namaBarang: "Meja siswa", kodeBarang: "R1-001", kategori: "Perabot",
          trackingMode: "group", jumlah: 10, kodeRuang: "R1", kondisi: "BAIK",
          nilaiPerolehan: 1000000, tahun: 2026
        }
      }
    }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.success, true);
    assert.ok(committed);
    const names = committed.writes.map(write => write.update && write.update.name || "");
    assert.ok(names.some(name => name.includes("/assets/")));
    assert.ok(names.some(name => name.includes("/assetEvents/")));
    assert.ok(names.some(name => name.includes("/auditLogs/")));
    assert.ok(names.some(name => name.includes("/syncOutbox/")));
    assert.ok(names.some(name => name.includes("/idempotency/")));
  } finally {
    global.fetch = originalFetch;
  }
});

test("room-scoped roles cannot create master assets", async () => {
  const originalFetch = global.fetch;
  global.fetch = async () => { throw new Error("Firestore must not be called for denied operation"); };
  try {
    const res = mockRes();
    await handler({
      method: "POST",
      headers: { authorization: session("student", ["R1"]), "idempotency-key": "test-denied-001" },
      body: { action: "createAsset", asset: { namaBarang: "Meja", kategori: "Perabot", kodeRuang: "R1", trackingMode: "group", jumlah: 1 } }
    }, res);
    assert.equal(res.statusCode, 403);
    assert.equal(res.body.code, "forbidden");
  } finally {
    global.fetch = originalFetch;
  }
});

test("partial grouped-asset movement conserves quantity in one commit", async () => {
  const originalFetch = global.fetch;
  let committed = null;
  global.fetch = async (url, options = {}) => {
    if (String(url).includes("oauth2.googleapis.com/token")) return response(200, { access_token: "test-token", expires_in: 3600 });
    if (String(url).includes("/documents/assets/asset-1")) return response(200, assetDocument());
    if (String(url).includes("/documents/rooms?")) return response(200, { documents: [roomDocument("R1"), roomDocument("R2")] });
    if (String(url).includes("/documents/idempotency/")) return response(404, { error: { status: "NOT_FOUND" } });
    if (String(url).includes("/documents:commit")) {
      committed = JSON.parse(options.body);
      return response(200, { writeResults: [] });
    }
    throw new Error("Unexpected test fetch: " + url);
  };
  try {
    const res = mockRes();
    await handler({
      method: "POST",
      headers: { authorization: session("staff_sarpras"), "idempotency-key": "test-move-asset-001" },
      body: { action: "moveAsset", assetId: "asset-1", revision: 2, jumlah: 3, kodeRuangTujuan: "R2", reason: "Redistribusi" }
    }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.success, true);
    const assetWrites = committed.writes.filter(write => write.update && write.update.name.includes("/assets/"));
    assert.equal(assetWrites.length, 2);
    const source = assetWrites.find(write => write.update.name.endsWith("/assets/asset-1"));
    const moved = assetWrites.find(write => !write.update.name.endsWith("/assets/asset-1"));
    assert.equal(Number(source.update.fields.jumlah.integerValue), 7);
    assert.equal(Number(moved.update.fields.jumlah.integerValue), 3);
    assert.ok(committed.writes.some(write => write.update && write.update.name.includes("/assetMovements/")));
  } finally {
    global.fetch = originalFetch;
  }
});

test("procurement can create the purchase and its asset atomically", async () => {
  const originalFetch = global.fetch;
  let committed = null;
  global.fetch = async (url, options = {}) => {
    if (String(url).includes("oauth2.googleapis.com/token")) return response(200, { access_token: "test-token", expires_in: 3600 });
    if (String(url).includes("/documents/rooms?")) return response(200, { documents: [roomDocument("R1")] });
    if (String(url).includes("/documents/assets?")) return response(200, { documents: [] });
    if (String(url).includes("/documents/idempotency/")) return response(404, { error: { status: "NOT_FOUND" } });
    if (String(url).includes("/documents:commit")) {
      committed = JSON.parse(options.body);
      return response(200, { writeResults: [] });
    }
    throw new Error("Unexpected test fetch: " + url);
  };
  try {
    const res = mockRes();
    await handler({
      method: "POST",
      headers: { authorization: session("staff_sarpras"), "idempotency-key": "test-purchase-001" },
      body: {
        action: "createPurchase",
        purchase: { nama: "Laptop", sumberDana: "BOS", tanggal: "2026-12-01", nilai: 5000000, jumlah: 1 },
        asset: { namaBarang: "Laptop", kodeBarang: "IT-001", kategori: "Elektronik", trackingMode: "unit", jumlah: 1, kodeRuang: "R1", kondisi: "BELUM_DINILAI", nilaiPerolehan: 5000000, tahun: 2026 }
      }
    }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.assetIds.length, 1);
    const names = committed.writes.map(write => write.update && write.update.name || "");
    assert.ok(names.some(name => name.includes("/purchases/")));
    assert.ok(names.some(name => name.includes("/assets/")));
    assert.ok(names.some(name => name.includes("/assetEvents/")));
    assert.ok(names.some(name => name.includes("/syncOutbox/")));
  } finally {
    global.fetch = originalFetch;
  }
});

test("teacher reports are limited to assigned rooms", async () => {
  const originalFetch = global.fetch;
  global.fetch = async (url, options = {}) => {
    if (String(url).includes("oauth2.googleapis.com/token")) return response(200, { access_token: "test-token", expires_in: 3600 });
    if (String(url).includes("/documents/rooms?")) return response(200, { documents: [roomDocument("R1")] });
    if (String(url).includes("/documents/idempotency/")) return response(404, { error: { status: "NOT_FOUND" } });
    if (String(url).includes("/documents:commit")) return response(200, { writeResults: [] });
    throw new Error("Unexpected test fetch: " + url);
  };
  try {
    const denied = mockRes();
    await handler({
      method: "POST",
      headers: { authorization: session("teacher", ["R1"]), "idempotency-key": "test-room-denied-001" },
      body: { action: "createMaintenance", report: { kodeRuang: "R2", judul: "Lampu", deskripsi: "Mati" } }
    }, denied);
    assert.equal(denied.statusCode, 403);
    assert.equal(denied.body.code, "room_forbidden");

    const allowed = mockRes();
    await handler({
      method: "POST",
      headers: { authorization: session("teacher", ["R1"]), "idempotency-key": "test-room-allowed-001" },
      body: { action: "createMaintenance", report: { kodeRuang: "R1", judul: "Lampu", deskripsi: "Mati" } }
    }, allowed);
    assert.equal(allowed.statusCode, 200);
    assert.equal(allowed.body.success, true);
  } finally {
    global.fetch = originalFetch;
  }
});
test("public-summary 403 dari Google menampilkan alasan aman tanpa rahasia", async () => {
  const originalFetch = global.fetch;
  global.fetch = async (url) => {
    if (String(url).includes("oauth2.googleapis.com")) return response(200, { access_token: "tok", expires_in: 3600 });
    return response(403, { error: { code: 403, status: "PERMISSION_DENIED", message: "secret-looking free text", details: [{ "@type": "type.googleapis.com/google.rpc.ErrorInfo", reason: "SERVICE_DISABLED" }] } });
  };
  try {
    const res = mockRes();
    await handler({ method: "GET", query: { op: "public-summary" }, headers: {} }, res);
    assert.equal(res.statusCode, 403);
    assert.equal(res.body.code, "firestore_permission_denied");
    assert.equal(res.body.reason, "SERVICE_DISABLED");
    assert.ok(!JSON.stringify(res.body).includes("secret-looking"));
  } finally {
    global.fetch = originalFetch;
  }
});
