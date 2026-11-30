"use strict";

const { randomUUID } = require("node:crypto");
const { Readable } = require("node:stream");
const { createGzip } = require("node:zlib");
const { pipeline } = require("node:stream/promises");
const { FieldPath } = require("firebase-admin/firestore");

const COLLECTIONS = Object.freeze([
    "users", "assets", "rooms", "maintenance", "reports",
    "logs", "master", "buildings", "procurements", "publicSummary"
]);
const PAGE_SIZE = 400;

function createBackupService({ db, bucket, now = () => new Date() }) {
    if (!db || !bucket) throw new TypeError("Firestore dan Storage bucket wajib tersedia.");

    async function runFullBackup({ uid }) {
        const createdAt = now();
        const backupId = createdAt.toISOString().replace(/[:.]/g, "-") + "-" + randomUUID();
        const objectPath = `sarprasin/backups/${createdAt.toISOString().slice(0, 10)}/${backupId}.jsonl.gz`;
        const file = bucket.file(objectPath);
        const counts = Object.fromEntries(COLLECTIONS.map((name) => [name, 0]));
        let totalDocuments = 0;

        async function* records() {
            yield JSON.stringify({
                recordType: "metadata",
                schemaVersion: 1,
                application: "SARPRASIN",
                createdAt: createdAt.toISOString(),
                requestedBy: uid,
                collections: COLLECTIONS
            }) + "\n";

            for (const name of COLLECTIONS) {
                let cursor = null;
                while (true) {
                    let query = db.collection(name)
                        .orderBy(FieldPath.documentId())
                        .limit(PAGE_SIZE);
                    if (cursor) query = query.startAfter(cursor);

                    const page = await query.get();
                    if (page.empty) break;
                    for (const document of page.docs) {
                        yield JSON.stringify({
                            recordType: "document",
                            collection: name,
                            id: document.id,
                            data: document.data()
                        }) + "\n";
                        counts[name]++;
                        totalDocuments++;
                    }
                    cursor = page.docs[page.docs.length - 1];
                    if (page.size < PAGE_SIZE) break;
                }
            }
        }

        try {
            await pipeline(
                Readable.from(records()),
                createGzip(),
                file.createWriteStream({
                    resumable: false,
                    validation: "crc32c",
                    metadata: {
                        contentType: "application/x-ndjson",
                        contentEncoding: "gzip",
                        cacheControl: "private, no-store",
                        metadata: {
                            backupId,
                            schemaVersion: "1",
                            createdBy: uid
                        }
                    }
                })
            );

            let compressedBytes = null;
            try {
                const [metadata] = await file.getMetadata();
                compressedBytes = Number(metadata.size) || null;
            } catch {
                // Backup is complete; byte count is informational only.
            }

            try {
                await db.collection("logs").add({
                    action: "BACKUP_CLOUD_EXPORT",
                    description: "Admin membuat backup Sarpras di private Firebase Storage.",
                    collection: "all-managed",
                    documentId: backupId,
                    uid,
                    timestamp: now().toISOString(),
                    additionalData: { objectPath, totalDocuments, collections: COLLECTIONS.length }
                });
            } catch (error) {
                console.error("Backup selesai tetapi audit log gagal ditulis.", error);
            }

            return {
                success: true,
                backupId,
                objectPath,
                totalDocuments,
                collectionCount: COLLECTIONS.length,
                counts,
                compressedBytes
            };
        } catch (error) {
            await file.delete({ ignoreNotFound: true }).catch(() => {});
            throw error;
        }
    }

    return { runFullBackup };
}

module.exports = { createBackupService, COLLECTIONS, PAGE_SIZE };
