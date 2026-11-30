import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

test("Firebase CLI deploy config references existing Sarprasin rules and indexes", () => {
  const config = JSON.parse(read("src/Sarpras/firebase.json"));
  assert.equal(config.firestore.rules, "rules/firestore.rules");
  assert.equal(config.firestore.indexes, "rules/firestore.indexes.json");
  assert.equal(config.storage.rules, "rules/storage.rules");
  for (const file of [config.firestore.rules, config.firestore.indexes, config.storage.rules]) {
    assert.ok(fs.existsSync(path.join(root, "src/Sarpras", file)), file + " must exist");
  }
  assert.equal("database" in config, false, "unused missing Realtime Database rules must not block Firebase CLI");
});

test("soft-delete helper atomically archives data and appends an audit record", () => {
  const source = read("src/Sarpras/firebase/index.js");
  assert.match(source, /export async function remove\(collectionName, id\)/);
  assert.match(source, /writeBatch\(db\)/);
  assert.match(source, /deleted: true/);
  assert.match(source, /deletedBy: actor/);
  assert.match(source, /action: "SOFT_DELETE"/);
  assert.match(source, /collectionName === COLLECTION\.USERS\) changes\.status = "nonaktif"/);
  assert.doesNotMatch(source, /return await deleteDoc\(doc\(db, collectionName, id\)\)/);
});

test("app lists hide soft-deleted rows and expose restore helper", () => {
  assert.match(read("src/Sarpras/assets/js/shared/admin-shell.js"), /row\.deleted !== true/);
  assert.match(read("src/Sarpras/firebase/index.js"), /export async function restore\(collectionName, id\)/);
});

test("deployed Firestore rules deny permanent deletion of operational records", () => {
  const rules = read("src/Sarpras/rules/firestore.rules");
  for (const collection of ["users", "rooms", "assets", "maintenance", "buildings", "procurements", "reports", "master", "publicSummary"]) {
    const block = rules.match(new RegExp("match \\/" + collection + "\\/[^{]+\\{([\\s\\S]*?)\\n    \\}", "m"));
    assert.ok(block, "rules block exists for " + collection);
    assert.match(block[1], /allow delete: if false/);
  }
});

test("student stays in the public catalog and out of the write-capable Firebase portal", () => {
  assert.doesNotMatch(read("src/Sarpras/config/portals.js"), /student/);
  assert.doesNotMatch(read("src/Sarpras/rules/firestore.rules"), /'student'/);
});
