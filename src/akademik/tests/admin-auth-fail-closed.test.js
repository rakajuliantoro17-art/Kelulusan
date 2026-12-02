const test = require("node:test");
const assert = require("node:assert");
const path = require("path");

const mod = path.resolve(__dirname, "../api/admin-auth.js");

function muat(env) {
    delete require.cache[mod];
    for (const k of ["ADMIN_PASSWORD", "ADMIN_SESSION_SECRET", "ADMIN_USERNAME"]) delete process.env[k];
    Object.assign(process.env, env);
    return require(mod);
}

test("tanpa env: tertutup (tidak ada password/secret bawaan)", () => {
    const a = muat({});
    assert.strictEqual(a.authConfigured(), false);
    assert.deepStrictEqual(a.verifyAdmin({ headers: {} }), { ok: false, configured: false });
});

test("secret < 32 karakter: tetap tertutup", () => {
    const a = muat({ ADMIN_PASSWORD: "x", ADMIN_SESSION_SECRET: "pendek" });
    assert.strictEqual(a.authConfigured(), false);
});

test("terkonfigurasi: tanpa token ditolak tapi configured=true", () => {
    const a = muat({ ADMIN_PASSWORD: "x", ADMIN_SESSION_SECRET: "s".repeat(40) });
    assert.strictEqual(a.authConfigured(), true);
    const r = a.verifyAdmin({ headers: {} });
    assert.strictEqual(r.ok, false);
    assert.strictEqual(r.configured, true);
});
