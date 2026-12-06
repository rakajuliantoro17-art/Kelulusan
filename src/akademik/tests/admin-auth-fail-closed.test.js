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

function minta(a, payload) {
    return { headers: { authorization: "Bearer " + a.signToken(payload) } };
}

test("hanya admin env yang lolos; token guru Kesiswaan ditolak", () => {
    const a = muat({ ADMIN_PASSWORD: "x", ADMIN_SESSION_SECRET: "s".repeat(40), ADMIN_USERNAME: "raka" });
    const exp = Math.floor(Date.now() / 1000) + 600;
    assert.strictEqual(a.verifyAdmin(minta(a, { u: "raka", exp })).ok, true);
    assert.strictEqual(a.verifyAdmin(minta(a, { u: "raka", r: "komisi", k: [], exp })).ok, true);
    assert.strictEqual(a.verifyAdmin(minta(a, { u: "bu.wali", r: "walikelas", k: ["X-1"], exp })).ok, false);
    assert.strictEqual(a.verifyAdmin(minta(a, { u: "pak.kes", r: "kesiswaan", exp })).ok, false);
    assert.strictEqual(a.verifyAdmin(minta(a, { u: "raka", r: "walikelas", k: ["X-1"], exp })).ok, false);
});
