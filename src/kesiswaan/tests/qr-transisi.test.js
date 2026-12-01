const test = require("node:test");
const assert = require("node:assert");
const crypto = require("crypto");
const path = require("path");

process.env.ADMIN_PASSWORD = "x";
process.env.ADMIN_SESSION_SECRET = "s".repeat(40);
delete process.env.QR_LEGACY_OFF;

const QR = require(path.resolve(__dirname, "../api/_lib/h/qr.js"));

function lama(nis) {
    const h = crypto.createHmac("sha256", process.env.ADMIN_SESSION_SECRET + "|qr1").update("qr1|" + nis).digest("hex").toUpperCase();
    return `SSK1.${nis}.${h.slice(0, 10)}`;
}

test("kartu baru berformat SSK2 dengan tanda tangan 32 hex dan terbaca", () => {
    const k = QR.kodeUntuk("17813");
    assert.match(k, /^SSK2\.17813\.[0-9A-F]{32}$/);
    assert.strictEqual(QR.urai(k), "17813");
});

test("masa transisi: SSK1 lama tetap diterima", () => {
    assert.strictEqual(QR.urai(lama("17813")), "17813");
});

test("tanda tangan salah ditolak (SSK1 dan SSK2)", () => {
    assert.strictEqual(QR.urai("SSK1.17813.0000000000"), null);
    assert.strictEqual(QR.urai("SSK2.17813." + "0".repeat(32)), null);
});

test("QR_LEGACY_OFF=1 mematikan SSK1 tetapi SSK2 tetap jalan", () => {
    process.env.QR_LEGACY_OFF = "1";
    assert.strictEqual(QR.urai(lama("17813")), null);
    assert.strictEqual(QR.urai(QR.kodeUntuk("17813")), "17813");
    delete process.env.QR_LEGACY_OFF;
});
