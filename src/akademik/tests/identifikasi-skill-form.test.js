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

test("pengiriman tetap nonaktif sampai backend terverifikasi", () => {
  assert.match(html, /<button[^>]*type="submit"[^>]*disabled/);
  assert.match(js, /belum tersedia/i);
});

test("JS membatasi pilihan minat dan opsi eksklusif", () => {
  assert.match(js, /data-exclusive/);
  assert.match(js, /data-max/);
});

test("tidak ada atribut id ganda", () => {
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(ids).size, ids.length);
});
