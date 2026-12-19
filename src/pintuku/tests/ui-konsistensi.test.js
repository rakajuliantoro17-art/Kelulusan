"use strict";
// Penjaga statis hasil audit UI desktop/mobile (PR fix/ui-audit-konsistensi).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const SRC = path.join(__dirname, "..", "..");
const read = (...p) => fs.readFileSync(path.join(SRC, ...p), "utf8");
const MOBILE_INPUT_RULE = /@media\s*\(max-width:\s*640px\)\s*\{[^}]*font-size:\s*16px\s*!important/;

test("setiap halaman dashboard PINTUKU punya viewport meta dan lang", () => {
  const dir = path.join(SRC, "pintuku", "dashboard");
  for (const f of fs.readdirSync(dir).filter((n) => n.endsWith(".html"))) {
    const html = fs.readFileSync(path.join(dir, f), "utf8");
    assert.match(html, /<meta[^>]+name=["']viewport["']/i, `${f}: viewport meta`);
    assert.match(html, /<html[^>]+lang=/i, `${f}: atribut lang`);
  }
});

test("css bersama memaksa input >=16px di mobile (anti zoom iOS)", () => {
  for (const rel of [
    ["pintuku", "assets", "css", "portal-shell.css"],
    ["pintuku", "assets", "css", "humas-alumni-public.css"],
    ["pintuku", "assets", "css", "humas-perizinan.css"],
    ["pintuku", "assets", "css", "tata-usaha-login.css"],
    ["akademik", "css", "digital-skill.css"],
    ["akademik", "css", "asesmen-hasil.css"],
    ["akademik", "css", "nilai.css"],
    ["akademik", "css", "rapor.css"],
  ]) {
    assert.match(read(...rel), MOBILE_INPUT_RULE, rel.join("/"));
  }
});

test("sarpras-user.js memakai $$ (querySelectorAll) sebelum forEach", () => {
  assert.doesNotMatch(read("pintuku", "assets", "js", "sarpras-user.js"), /(^|[^$])\$\([^)]*\)\.forEach/m);
});

test("Rasionalisasi mengatur font body; footer Simulasi TKA border-box", () => {
  assert.match(read("akademik", "css", "rasionalisasi.css"), /body\[data-page="rasionalisasi"\]\s*\{[^}]*font-family/);
  assert.match(read("akademik", "css", "simulasi-tka.css"), /\.tka-footer\s*\{[^}]*box-sizing:\s*border-box/);
});
