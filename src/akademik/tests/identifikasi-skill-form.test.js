"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const html = fs.readFileSync(path.join(__dirname, "../pages/identifikasi-skill.html"), "utf8");
const js = fs.readFileSync(path.join(__dirname, "../js/identifikasi-skill.js"), "utf8");

test("form memuat 12 butir skala 1-5 dengan domain", () => {
  const items = html.match(/class="digital-skill-scale"[^>]*data-domain="[a-z]+"/g) || [];
  assert.equal(items.length, 12);
  for (let i = 1; i <= 12; i++) {
    const n = "scale_" + String(i).padStart(2, "0");
    for (let v = 1; v <= 5; v++) {
      assert.ok(html.includes('name="' + n + '" value="' + v + '"'), n + " nilai " + v);
    }
  }
});

test("form memuat 4 soal pemahaman dan bagian minat/kesiapan", () => {
  for (let i = 1; i <= 4; i++) assert.ok(html.includes('name="know_0' + i + '"'));
  ["interests", "firstPriority", "workIdea", "confidence", "barriers", "learnStyle", "hope", "specialNeeds", "consent"].forEach((n) =>
    assert.ok(html.includes('name="' + n + '"'), n)
  );
  assert.ok(html.includes('data-max="3"'));
});

test("form mengirim ke endpoint asesmen, bukan nonaktif", () => {
  assert.doesNotMatch(html, /<button[^>]*type="submit"[^>]*disabled/);
  assert.match(js, /op=digital-skill-assessment/);
});

test("semua opsi di HTML sama dengan daftar yang divalidasi server", () => {
  const api = require("../api/digital-skill-assessment");
  const unesc = (t) => t.replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"');
  const has = (v) => assert.ok(html.includes('value="' + v.replace(/&/g, "&amp;") + '"') || html.includes('value="' + v + '"') || html.includes(unesc(v)), v);
  Object.values(api._ENUMS).forEach((o) => o.forEach(has));
  Object.values(api._MULTI).forEach((d) => d.options.forEach(has));
  api._KNOWLEDGE.forEach((q) => q.options.forEach(has));
  for (const [d, idx] of Object.entries(api._DOMAINS)) {
    idx.forEach((i) => {
      const re = new RegExp('name="scale_' + String(i).padStart(2, "0") + '_q"|id="scale_' + String(i).padStart(2, "0") + '_q"');
      assert.match(html, re);
      const blk = html.split('id="scale_' + String(i).padStart(2, "0") + '_q"')[0].split('<div class="digital-skill-scale"').pop();
      assert.ok(blk.includes('data-domain="' + d + '"'), "domain " + d + " butir " + i);
    });
  }
});

test("JS membatasi pilihan minat dan opsi eksklusif", () => {
  assert.match(js, /data-exclusive/);
  assert.match(js, /data-max/);
});

test("tidak ada atribut id ganda", () => {
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(ids).size, ids.length);
});
