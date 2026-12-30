"use strict";
// Penjaga statis navigasi seragam modul Sarpras (sidebar + submenu, tanpa gaya hyperlink).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const SRC = path.join(__dirname, "..", "..");
const read = (...p) => fs.readFileSync(path.join(SRC, ...p), "utf8");
const PAGES = { "sarpras.html": "public", "sarpras-admin.html": "admin", "sarpras-eksekutif.html": "eksekutif", "sarpras-pengguna.html": "pengguna" };

test("keempat halaman Sarpras memuat navigasi seragam", () => {
  for (const [file, key] of Object.entries(PAGES)) {
    const html = read("pintuku", "dashboard", file);
    assert.match(html, new RegExp(`<main[^>]*data-sa-page="${key}"`), `${file}: data-sa-page`);
    assert.match(html, /assets\/css\/sarpras-nav\.css/, `${file}: css`);
    assert.match(html, /assets\/js\/sarpras-nav\.js/, `${file}: js`);
  }
});

test("sarpras-nav.js mengenal semua halaman dan menyatu dengan sidebar modul", () => {
  const js = read("pintuku", "assets", "js", "sarpras-nav.js");
  for (const key of Object.values(PAGES)) assert.match(js, new RegExp(`\\b${key}:\\s*\\{`), `PAGES.${key}`);
  assert.match(js, /getElementById\("spSidebar"\)/);
  assert.match(js, /hashchange/);
});

test("tautan Sarpras tidak bergaya hyperlink dan kartu bisa diklik penuh", () => {
  const css = read("pintuku", "assets", "css", "sarpras-nav.css");
  assert.match(css, /text-decoration:\s*none/);
  assert.match(css, /\.sa-off,\s*\.sa-gone\s*\{\s*display:\s*none\s*!important/);
});

test("CSS Sarpras tidak memakai font di bawah 12px", () => {
  const dir = path.join(SRC, "pintuku", "assets", "css");
  for (const f of fs.readdirSync(dir).filter((n) => /^sarpras-.*\.css$/.test(n))) {
    const css = fs.readFileSync(path.join(dir, f), "utf8");
    for (const m of css.matchAll(/font-size:\s*([\d.]+)px/g)) {
      assert.ok(Number(m[1]) >= 12 || /print/.test(css.slice(0, m.index)), `${f}: font-size ${m[1]}px`);
    }
  }
});

test("label menu baru ada di kamus i18n", () => {
  const i18n = read("pintuku", "assets", "js", "sarpras-i18n.js");
  for (const l of ["Ikhtisar", "Menu halaman", "Stock opname"]) assert.ok(i18n.includes(l), l);
});

test("peningkatan counter KPI, sparkline tooltip, dan rail dimuat di semua halaman Sarpras", () => {
  for (const file of Object.keys(PAGES)) {
    const html = read("pintuku", "dashboard", file);
    assert.match(html, /assets\/js\/sarpras-enhance\.js/, `${file}: js`);
    assert.match(html, /assets\/css\/sarpras-enhance\.css/, `${file}: css`);
  }
  const js = read("pintuku", "assets", "js", "sarpras-enhance.js");
  assert.match(js, /prefers-reduced-motion/);
  assert.match(js, /window\.SarprasSpark/);
  assert.match(js, /role", "tooltip"/);
  assert.match(js, /ArrowLeft/);
  assert.match(js, /sa-rail-toggle/);
});

test("menu gear Humas memuat akses Staf/Admin dan Wakasek/Kepsek", () => {
  const js = read("pintuku", "assets", "js", "portal-settings.js");
  assert.match(js, /portalModule === "humas"/);
  assert.match(js, /AKSES PETUGAS HUMAS/);
  assert.match(js, /"\/humas\/kemitraan"/);
  assert.match(js, /"\/humas\/admin"/);
});
