"use strict";

const { randomUUID } = require("node:crypto");
const { Readable } = require("node:stream");
const { createGzip, createGunzip } = require("node:zlib");
const { pipeline } = require("node:stream/promises");
const readline = require("node:readline");
const {
    FieldPath, Timestamp, GeoPoint, DocumentReference
} = require("firebase-admin/firestore");

const COLLECTIONS = Object.freeze([
    "users", "assets", "rooms", "maintenance", "reports",
    "logs", "master", "buildings", "procurements", "publicSummary"
]);
const COLLECTION_SET = new Set(COLLECTIONS);
const PAGE_SIZE = 400;
const RESTORE_DOCUMENT_LIMIT = 100000;
const RESTORE_UNCOMPRESSED_LIMIT = 256 * 1024 * 1024;

function encodeBackupValue(value) {
    if (value instanceof Timestamp) {
        return { $sarprasBackupType: "timestamp", seconds: value.seconds, nanoseconds: value.nanoseconds };
    }
    if (value instanceof GeoPoint) {
        return { $sarprasBackupType: "geopoint", latitude: value.latitude, longitude: value.longitude };
    }
    if (value instanceof DocumentReference) {
        return { $sarprasBackupType: "reference", path: value.path };
    }
    if (Buffer.isBuffer(value) || value instanceof Uint8Array) {
        return { $sarprasBackupType: "bytes", base64: Buffer.from(value).toString("base64") };
    }
    if (Array.isArray(value)) return value.map(encodeBackupValue);
    if (value && typeof value === "object") {
        const encoded = Object.fromEntries(Object.entries(value).map(([key, item]) => [key, encodeBackupValue(item)]));
        return Object.hasOwn(value, "$sarprasBackupType")
            ? { $sarprasBackupType: "object", value: encoded }
            : encoded;
    }
    return value;
}

function decodeBackupValue(value, schemaVersion, db) {
    if (Array.isArray(value)) return value.map((item) => decodeBackupValue(item, schemaVersion, db));
    if (!value || typeof value !== "object") return value;

    const keys = Object.keys(value);
    if (value.$sarprasBackupType === "timestamp" && keys.length === 3) {
        if (!Number.isInteger(value.seconds) || !Number.isInteger(value.nanoseconds) ||
            value.nanoseconds < 0 || value.nanoseconds >= 1000000000) {
            throw new Error("Timestamp pada arsip backup tidak valid.");
        }
        return new Timestamp(value.seconds, value.nanoseconds);
    }
    if (value.$sarprasBackupType === "geopoint" && keys.length === 3) {
        return new GeoPoint(value.latitude, value.longitude);
    }
    if (value.$sarprasBackupType === "reference" && keys.length === 2) {
        const path = String(value.path || "");
        if (!path || path.split("/").some((part) => !part)) {
            throw new Error("Referensi dokumen pada arsip backup tidak valid.");
        }
        return db.doc(path);
    }
    if (value.$sarprasBackupType === "bytes" && keys.length === 2 &&
        typeof value.base64 === "string" && /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value.base64)) {
        return Buffer.from(value.base64, "base64");
    }

    if (schemaVersion === 1 && keys.length === 2 &&
        Number.isInteger(value._seconds) && Number.isInteger(value._nanoseconds)) {
        return new Timestamp(value._seconds, value._nanoseconds);
    }
    if (schemaVersion === 1 && keys.length === 2 &&
        Number.isFinite(value._latitude) && Number.isFinite(value._longitude)) {
        return new GeoPoint(value._latitude, value._longitude);
    }
    if (schemaVersion === 1 && value._path && value._firestore) {
        throw new Error("Arsip lama berisi referensi dokumen dengan format yang tidak dapat dipulihkan dengan aman.");
    }

    if (Object.hasOwn(value, "$sarprasBackupType")) {
        if (value.$sarprasBackupType === "object" && keys.length === 2 &&
            value.value && typeof value.value === "object" && !Array.isArray(value.value)) {
            return decodeBackupValue(value.value, schemaVersion, db);
        }
        throw new Error("Nilai bertipe pada arsip backup tidak valid.");
    }
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [
        key, decodeBackupValue(item, schemaVersion, db)
    ]));
}

function createBackupService({ db, bucket, now = () => new Date() }) {
    if (!db || !bucket) throw new TypeError("Firestore dan Storage bucket wajib tersedia.");

    function backupFilePath(backupId) {
        const match = /^(\d{4}-\d{2}-\d{2})-([A-Za-z0-9_-]{1,40})$/.exec(String(backupId || ""));
        if (!match) throw new TypeError("ID backup tidak valid.");
        const date = match[1];
        const parsedDate = new Date(date + "T00:00:00.000Z");
        if (!Number.isFinite(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date) {
            throw new TypeError("Tanggal ID backup tidak valid.");
        }
        return `sarprasin/backups/${date}/${backupId}.jsonl.gz`;
    }

    async function runFullBackup({ uid, idempotencyKey = null }) {
        const createdAt = now();
        const date = createdAt.toISOString().slice(0, 10);
        const key = idempotencyKey == null ? randomUUID() : String(idempotencyKey);
        if (!/^[A-Za-z0-9_-]{1,40}$/.test(key)) throw new TypeError("Kunci backup tidak valid.");
        const backupId = `${date}-${key}`;
        const objectPath = `sarprasin/backups/${date}/${backupId}.jsonl.gz`;
        const file = bucket.file(objectPath);
        const counts = Object.fromEntries(COLLECTIONS.map((name) => [name, 0]));
        let totalDocuments = 0;
        let uncompressedBytes = 0;
        const jsonLine = (record) => {
            const line = JSON.stringify(record) + "\n";
            uncompressedBytes += Buffer.byteLength(line, "utf8");
            if (uncompressedBytes > RESTORE_UNCOMPRESSED_LIMIT) {
                throw new Error("Backup cloud melebihi batas 256 MB untuk pemulihan.");
            }
            return line;
        };

        async function* records() {
            yield jsonLine({
                recordType: "metadata",
                schemaVersion: 2,
                application: "SARPRASIN",
                createdAt: createdAt.toISOString(),
                requestedBy: uid,
                collections: COLLECTIONS
            });

            for (const name of COLLECTIONS) {
                let cursor = null;
                while (true) {
                    let query = db.collection(name).orderBy(FieldPath.documentId()).limit(PAGE_SIZE);
                    if (cursor) query = query.startAfter(cursor);
                    const page = await query.get();
                    if (page.empty) break;
                    for (const document of page.docs) {
                        if (totalDocuments >= RESTORE_DOCUMENT_LIMIT) {
                            throw new Error("Backup cloud melebihi batas 100.000 dokumen untuk pemulihan.");
                        }
                        yield jsonLine({
                            recordType: "document",
                            collection: name,
                            id: document.id,
                            data: encodeBackupValue(document.data())
                        });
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
                    resumable: true,
                    chunkSize: 8 * 1024 * 1024,
                    validation: "crc32c",
                    metadata: {
                        contentType: "application/x-ndjson",
                        contentEncoding: "gzip",
                        cacheControl: "private, no-store",
                        metadata: { backupId, schemaVersion: "2", createdBy: uid }
                    }
                })
            );

            let compressedBytes = null;
            try {
                const [metadata] = await file.getMetadata();
                compressedBytes = Number(metadata.size) || null;
            } catch {
                // Byte count is informational; the stream completed successfully.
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
                success: true, backupId, objectPath, totalDocuments,
                collectionCount: COLLECTIONS.length, counts, compressedBytes
            };
        } catch (error) {
            await file.delete({ ignoreNotFound: true }).catch(() => {});
            throw error;
        }
    }

    async function listBackups({ limit = 50 } = {}) {
        const maxItems = Math.min(100, Math.max(1, Number(limit) || 50));
        const [files] = await bucket.getFiles({ prefix: "sarprasin/backups/" });
        return files
            .filter((item) => /^sarprasin\/backups\/\d{4}-\d{2}-\d{2}\/\d{4}-\d{2}-\d{2}-[A-Za-z0-9_-]{1,40}\.jsonl\.gz$/.test(item.name))
            .sort((a, b) => b.name.localeCompare(a.name))
            .slice(0, maxItems)
            .map((item) => {
                const match = /\/(\d{4}-\d{2}-\d{2})\/([^/]+)\.jsonl\.gz$/.exec(item.name);
                return { backupId: match[2], objectPath: item.name, date: match[1] };
            });
    }

    async function inspectBackup(file, backupId) {
        const [exists] = await file.exists();
        if (!exists) {
            const error = new Error("Arsip backup tidak ditemukan.");
            error.code = "not-found";
            throw error;
        }
        const [metadata] = await file.getMetadata();
        if (metadata.metadata?.backupId !== backupId || metadata.contentEncoding !== "gzip" ||
            !metadata.generation) {
            throw new Error("Metadata arsip tidak cocok atau format kompresi tidak didukung.");
        }

        const generationFile = bucket.file(file.name, { generation: metadata.generation });
        let header = null;
        const idsByCollection = new Map(COLLECTIONS.map((name) => [name, new Set()]));
        const counts = Object.fromEntries(COLLECTIONS.map((name) => [name, 0]));
        let totalDocuments = 0;
        let uncompressedBytes = 0;

        for await (const line of readLines(generationFile)) {
            uncompressedBytes += Buffer.byteLength(line, "utf8") + 1;
            if (uncompressedBytes > RESTORE_UNCOMPRESSED_LIMIT) {
                const error = new Error("Ukuran arsip terurai melewati batas 256 MB.");
                error.code = "resource-exhausted";
                throw error;
            }
            if (!line) throw new Error("Arsip berisi baris kosong yang tidak valid.");
            let record;
            try {
                record = JSON.parse(line);
            } catch {
                throw new Error("Arsip backup berisi JSON yang rusak.");
            }

            if (!header) {
                if (record.recordType !== "metadata" || record.application !== "SARPRASIN" ||
                    ![1, 2].includes(record.schemaVersion) ||
                    !Array.isArray(record.collections) ||
                    record.collections.length !== COLLECTIONS.length ||
                    record.collections.some((name, index) => name !== COLLECTIONS[index])) {
                    throw new Error("Header atau skema arsip backup tidak didukung.");
                }
                header = record;
                continue;
            }

            if (record.recordType !== "document" || !COLLECTION_SET.has(record.collection) ||
                typeof record.id !== "string" || !record.id || record.id.includes("/") ||
                record.id.length > 1500 || !record.data || typeof record.data !== "object" ||
                Array.isArray(record.data)) {
                throw new Error("Dokumen di arsip backup tidak valid.");
            }
            const ids = idsByCollection.get(record.collection);
            if (ids.has(record.id)) throw new Error("Arsip memuat ID dokumen ganda.");
            // Decode during the validation pass so malformed typed values fail before any writes.
            decodeBackupValue(record.data, header.schemaVersion, db);
            ids.add(record.id);
            counts[record.collection]++;
            totalDocuments++;
            if (totalDocuments > RESTORE_DOCUMENT_LIMIT) {
                const error = new Error("Arsip melewati batas 100.000 dokumen untuk restore.");
                error.code = "resource-exhausted";
                throw error;
            }
        }

        if (!header) throw new Error("Arsip backup kosong.");
        if (metadata.metadata?.schemaVersion !== String(header.schemaVersion)) {
            throw new Error("Versi skema metadata Storage dan isi arsip tidak cocok.");
        }
        return {
            schemaVersion: header.schemaVersion,
            counts,
            totalDocuments,
            uncompressedBytes,
            generation: String(metadata.generation)
        };
    }

    async function* readLines(file) {
        const input = file.createReadStream().pipe(createGunzip());
        const lines = readline.createInterface({ input, crlfDelay: Infinity });
        try {
            for await (const line of lines) yield line;
        } finally {
            lines.close();
        }
    }

    async function restoreBackup({ backupId, uid }) {
        const objectPath = backupFilePath(backupId);
        const latestFile = bucket.file(objectPath);
        const summary = await inspectBackup(latestFile, backupId);
        // Pin the second pass to the exact Storage generation validated above.
        const file = bucket.file(objectPath, { generation: summary.generation });
        let restoredDocuments = 0;
        let skippedExistingLogs = 0;
        let batch = db.batch();
        let queued = 0;
        let logCreates = [];

        async function flushLogCreates() {
            const results = await Promise.all(logCreates);
            logCreates = [];
            for (const result of results) {
                if (result.ok) {
                    restoredDocuments++;
                } else if (result.error.code === 6 || result.error.code === "already-exists" ||
                    result.error.code === "ALREADY_EXISTS") {
                    skippedExistingLogs++;
                } else {
                    throw result.error;
                }
            }
        }

        for await (const line of readLines(file)) {
            const record = JSON.parse(line);
            if (record.recordType === "metadata") continue;
            const reference = db.collection(record.collection).doc(record.id);
            const data = decodeBackupValue(record.data, summary.schemaVersion, db);

            if (record.collection === "logs") {
                logCreates.push(reference.create(data).then(
                    () => ({ ok: true }),
                    (error) => ({ ok: false, error })
                ));
                if (logCreates.length >= 50) await flushLogCreates();
            } else {
                batch.set(reference, data);
                queued++;
                restoredDocuments++;
                if (queued >= PAGE_SIZE) {
                    await batch.commit();
                    batch = db.batch();
                    queued = 0;
                }
            }
        }
        if (queued) await batch.commit();
        if (logCreates.length) await flushLogCreates();

        let auditLogged = true;
        try {
            await db.collection("logs").add({
                action: "BACKUP_CLOUD_RESTORE",
                description: "Admin memulihkan arsip backup Sarpras dari Firebase Storage.",
                collection: "all-managed",
                documentId: backupId,
                uid,
                timestamp: now().toISOString(),
                additionalData: { objectPath, restoredDocuments, skippedExistingLogs, counts: summary.counts }
            });
        } catch (error) {
            auditLogged = false;
            console.error("Restore selesai tetapi audit log gagal ditulis.", error);
        }

        return {
            success: true, backupId, objectPath, totalDocuments: summary.totalDocuments,
            restoredDocuments, skippedExistingLogs, counts: summary.counts, auditLogged
        };
    }

    async function pruneOldBackups({ retentionDays = 30 } = {}) {
        const days = Number(retentionDays);
        if (!Number.isInteger(days) || days < 1 || days > 365) {
            throw new TypeError("Masa retensi backup harus 1-365 hari.");
        }
        const cutoffDate = new Date(now().getTime() - days * 24 * 60 * 60 * 1000)
            .toISOString().slice(0, 10);
        const [files] = await bucket.getFiles({ prefix: "sarprasin/backups/" });
        const expired = files.filter((item) => {
            const match = /^sarprasin\/backups\/(\d{4}-\d{2}-\d{2})\//.exec(item.name);
            return match && match[1] < cutoffDate;
        });
        await Promise.all(expired.map((item) => item.delete({ ignoreNotFound: true })));
        return { deletedFiles: expired.length, cutoffDate };
    }

    return { runFullBackup, listBackups, restoreBackup, pruneOldBackups };
}

module.exports = { createBackupService, COLLECTIONS, PAGE_SIZE };
