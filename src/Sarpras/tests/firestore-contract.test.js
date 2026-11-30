import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { Script } from "node:vm";

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

test("Firebase CLI config points to existing rules and indexes", () => {
  const config = JSON.parse(read("src/Sarpras/firebase.json"));
  assert.equal(config.firestore.rules, "rules/firestore.rules");
  assert.equal(config.firestore.indexes, "rules/firestore.indexes.json");
  assert.equal(config.storage.rules, "rules/storage.rules");
  for (const file of [config.firestore.rules, config.firestore.indexes, config.storage.rules]) {
    assert.ok(fs.existsSync(path.join(root, "src/Sarpras", file)), file + " must exist");
  }
  assert.equal("database" in config, false, "unused Realtime Database config must not reference a missing rules file");
});

test("soft-delete atomically updates the record and creates an audit event", () => {
  const source = read("src/Sarpras/firebase/index.js");
  assert.match(source, /export async function remove\(collectionName, id\)/);
  assert.match(source, /writeBatch\(db\)/);
  assert.match(source, /deleted: true/);
  assert.match(source, /deletedBy: actor/);
  assert.match(source, /action: "SOFT_DELETE"/);
  assert.match(source, /collectionName === COLLECTION\.USERS\) changes\.status = "nonaktif"/);
  assert.doesNotMatch(source, /return await deleteDoc\(doc\(db, collectionName, id\)\)/);
});

test("archived records are excluded from normal list views and can be restored", () => {
  assert.match(read("src/Sarpras/assets/js/shared/admin-shell.js"), /row\.deleted !== true/);
  assert.match(read("src/Sarpras/firebase/index.js"), /export async function restore\(collectionName, id\)/);
});

test("deployed Firestore rules deny permanent deletes", () => {
  const rules = read("src/Sarpras/rules/firestore.rules");
  const collections = ["users", "rooms", "assets", "maintenance", "buildings", "procurements", "reports", "master", "publicSummary"];
  for (const collection of collections) {
    const block = rules.match(new RegExp(`match \\/${collection}\\/\\{[^}]+\\}\\s*\\{([\\s\\S]*?)\
\\s*\\}`, "m"));
    assert.ok(block, "rules block exists for " + collection);
    assert.match(block[1], /allow delete: if false/);
  }
});

test("student remains limited to the public catalog", () => {
  assert.doesNotMatch(read("src/Sarpras/config/portals.js"), /student/);
  assert.doesNotMatch(read("src/Sarpras/rules/firestore.rules"), /'student'/);
  assert.match(read("src/server/api/sarpras-auth.js"), /student/);
});

test("maintenance status updates are atomic and audited", () => {
  const service = read("src/Sarpras/firebase/index.js");
  const page = read("src/Sarpras/assets/js/pages/admin-maintenance.js");
  assert.match(service, /export async function updateMaintenance\(id, data\)/);
  assert.match(service, /action: "MAINTENANCE_UPDATE"/);
  assert.match(service, /status: \{ from: previousStatus \?\? null, to: changes\.status \}/);
  assert.match(page, /await updateMaintenance\(row\.id/);
  assert.match(page, /row\.updatedAt=new Date\(\)\.toISOString\(\)/);
});

test("reports export CSV, filter uncertain dates out of bounded ranges, and hide asset value for non-admin roles", () => {
  const page = read("src/Sarpras/assets/js/pages/admin-laporan.js");
  const html = read("src/Sarpras/legacy/pages/admin/laporan/index.html");
  assert.match(page, /if \(\(from \|\| to\) && !date\) return false/);
  assert.match(page, /key!==\"nilaiPerolehan\" \|\| role===\"admin\"/);
  assert.match(page, /downloadCsv\(spec\.label,rows,currentFields\)/);
  assert.match(page, /window\.print\(\)/);
  assert.match(html, /Buat &amp; unduh CSV/);
  assert.match(html, /Cetak \/ PDF/);
});

test("archive restore controls match Firestore data-editor roles", () => {
  const page = read("src/Sarpras/assets/js/pages/admin-arsip.js");
  assert.match(page, /canRestore = \["admin", "staff", "arsiparis"\]\.includes\(role\)/);
  assert.match(page, /state\.canRestore \? .*data-act="restore"/);
});

test("administrative backup is protected, local-only, and audited", () => {
  const settings = read("src/Sarpras/assets/js/pages/admin-settings.js");
  const shell = read("src/Sarpras/assets/js/shared/admin-shell.js");
  assert.match(shell, /key: "settings"[\s\S]*?roles: \["admin"\]/);
  assert.match(settings, /async function exportBackup\(\)/);
  assert.match(settings, /COLLECTION\.USERS[\s\S]*COLLECTION\.LOGS/);
  assert.match(settings, /tidak dikirim ke layanan lain/);
  assert.match(settings, /action: "BACKUP_EXPORT"/);
  assert.match(settings, /JSON\.stringify\(backup, null, 2\)/);
});

test("asset labels encode a validated QR that only resolves against assigned room assets", () => {
  const admin = read("src/Sarpras/assets/js/pages/admin-asset.js");
  const user = read("src/Sarpras/assets/js/pages/user.js");
  const validator = read("src/Sarpras/qr/qr.validator.js");
  assert.match(admin, /generatePayload\(\{ id: row\.id, code: row\.kodeBarang \|\| \"\", room: row\.kodeRuang \|\| \"\" \}\)/);
  assert.match(admin, /import\(\"qrcode\"\)/);
  assert.match(user, /import\(\"html5-qrcode\"\)/);
  assert.match(user, /validateQR\(payload\).*item\.id === payload\.id/);
  assert.match(user, /state\.myCodes\.includes\(item\.kodeRuang\)/);
  assert.match(validator, /payload\.prefix === QR_PREFIX/);
  assert.match(validator, /typeof payload\.room === \"string\"/);
});

test("QR parser rejects malformed payload field counts", () => {
  const parser = read("src/Sarpras/qr/qr.parser.js");
  assert.match(parser, /parts\.length !== 5/);
  assert.match(parser, /typeof text !== \"string\"/);
});

test("legacy Apps Script menu does not claim an unconfigured sync or data backup succeeded", () => {
  const sync = read("src/Sarpras/appscript/Sync.gs");
  const backup = read("src/Sarpras/appscript/Backup.gs");
  assert.match(sync, /Sinkronisasi belum berjalan/);
  assert.doesNotMatch(sync, /Sinkronisasi berhasil dijalankan/);
  assert.match(backup, /Backup data belum dijalankan/);
  assert.doesNotMatch(backup, /\[\s*new Date\(\),\s*\"SUCCESS\"/);
  assert.doesNotMatch(backup, /Backup Engine aktif\./);
  assert.doesNotMatch(backup, /SPREADSHEET_ID/);
});

test("Apps Script reports integration limits and does not claim migration, restore, or cloud backup succeeded", () => {
  const code = read("src/Sarpras/appscript/Code.gs");
  const migration = read("src/Sarpras/appscript/Migration.gs");
  const restore = read("src/Sarpras/appscript/Restore.gs");
  const scheduler = read("src/Sarpras/appscript/Scheduler.gs");
  assert.match(code, /OK_WITH_LIMITATIONS/);
  assert.match(code, /getActiveSarprasSpreadsheet/);
  assert.match(migration, /Migrasi belum dijalankan/);
  assert.doesNotMatch(migration, /Migrasi selesai/);
  assert.match(restore, /Restore belum dijalankan/);
  assert.doesNotMatch(restore, /Restore selesai/);
  assert.match(scheduler, /Backup terjadwal belum tersedia/);
  assert.doesNotMatch(scheduler, /Semua trigger berhasil dibuat/);
});

test("Apps Script source parses and no longer depends on a removed spreadsheet ID", () => {
  const names = ["Backup", "Code", "Logger", "Migration", "Report", "Restore", "Scheduler", "Sync", "Validation"];
  for (const name of names) {
    const file = `src/Sarpras/appscript/${name}.gs`;
    const source = read(file);
    assert.doesNotThrow(() => new Script(source, { filename: file }), file);
    assert.doesNotMatch(source, /SPREADSHEET_ID|openById\(/);
  }
  assert.match(read("src/Sarpras/appscript/Code.gs"), /getActiveSarprasSpreadsheet/);
});

test("Apps Script shared functions have no duplicate global declarations", () => {
  const names = ["Backup", "Code", "Logger", "Migration", "Report", "Restore", "Scheduler", "Sync", "Validation"];
  const declarations = new Map();
  for (const name of names) {
    const source = read(`src/Sarpras/appscript/${name}.gs`);
    for (const [, fn] of source.matchAll(/^function\s+(\w+)\s*\(/gm)) {
      declarations.set(fn, (declarations.get(fn) || 0) + 1);
    }
  }
  assert.deepEqual([...declarations].filter(([, count]) => count > 1), []);
  assert.match(read("src/Sarpras/appscript/Code.gs"), /function ensureSheet/);
});
