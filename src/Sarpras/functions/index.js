/**
 * ==========================================================
 * SARPRASIN 2.0
 * Cloud Functions entry point
 * ==========================================================
 */

"use strict";

const { initializeApp } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");
const { getFirestore } = require("firebase-admin/firestore");
const { getStorage } = require("firebase-admin/storage");
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { onSchedule } = require("firebase-functions/v2/scheduler");
const logger = require("firebase-functions/logger");

const { createHandlers, AppError } = require("./userAdmin");
const { createBackupService } = require("./backup");

initializeApp();

const db = getFirestore();
const handlers = createHandlers({ auth: getAuth(), db });
const backupService = createBackupService({ db, bucket: getStorage().bucket() });

const OPTIONS = {
    region: "asia-southeast2",
    maxInstances: 5,
    cors: true
};

function guarded(name) {
    return onCall(OPTIONS, async (request) => {
        if (!request.auth) {
            throw new HttpsError("unauthenticated", "Silakan login terlebih dahulu.");
        }

        const caller = {
            uid: request.auth.uid,
            email: request.auth.token.email || null
        };

        try {
            return await handlers[name](caller, request.data || {});
        } catch (error) {
            if (error instanceof AppError) {
                throw new HttpsError(error.code, error.message);
            }
            logger.error(`${name} gagal`, error);
            throw new HttpsError("internal", "Terjadi kesalahan di server. Coba lagi.");
        }
    });
}

exports.createUserAccount = guarded("createUserAccount");
exports.updateUserAccount = guarded("updateUserAccount");
exports.setUserPassword = guarded("setUserPassword");
exports.deleteUserAccount = guarded("deleteUserAccount");

async function requireActiveSarprasAdmin(request) {
    if (!request.auth) {
        throw new HttpsError("unauthenticated", "Silakan login terlebih dahulu.");
    }
    const profileSnapshot = await db.doc(`users/${request.auth.uid}`).get();
    const profile = profileSnapshot.exists ? profileSnapshot.data() : null;
    if (!profile || profile.role !== "admin" || profile.status === "nonaktif" || profile.deleted === true) {
        throw new HttpsError("permission-denied", "Hanya Admin aktif yang boleh mengelola backup cloud.");
    }
    return request.auth.uid;
}

exports.createSarprasBackup = onCall({
    ...OPTIONS,
    maxInstances: 1,
    memory: "1GiB",
    timeoutSeconds: 540
}, async (request) => {
    const uid = await requireActiveSarprasAdmin(request);
    try {
        return await backupService.runFullBackup({ uid });
    } catch (error) {
        logger.error("createSarprasBackup gagal", { uid: request.auth.uid, error });
        throw new HttpsError("internal", "Backup cloud gagal. Periksa konfigurasi Firebase Storage dan coba lagi.");
    }
});


exports.listSarprasBackups = onCall(OPTIONS, async (request) => {
    const uid = await requireActiveSarprasAdmin(request);
    try {
        return { backups: await backupService.listBackups({ limit: 50 }) };
    } catch (error) {
        logger.error("listSarprasBackups gagal", { uid, error });
        throw new HttpsError("internal", "Daftar backup cloud gagal dimuat.");
    }
});

exports.restoreSarprasBackup = onCall({
    ...OPTIONS,
    maxInstances: 1,
    memory: "1GiB",
    timeoutSeconds: 540
}, async (request) => {
    const uid = await requireActiveSarprasAdmin(request);
    const backupId = typeof request.data?.backupId === "string" ? request.data.backupId : "";
    try {
        return await backupService.restoreBackup({ backupId, uid });
    } catch (error) {
        logger.error("restoreSarprasBackup gagal", { uid, backupId, error });
        if (error.code === "not-found") throw new HttpsError("not-found", error.message);
        if (error.code === "resource-exhausted") throw new HttpsError("resource-exhausted", error.message);
        if (error instanceof TypeError) throw new HttpsError("invalid-argument", error.message);
        throw new HttpsError("failed-precondition", error.message || "Restore backup gagal.");
    }
});

exports.scheduledSarprasBackup = onSchedule({
    region: "asia-southeast2",
    schedule: "0 2 * * *",
    timeZone: "Asia/Jakarta",
    maxInstances: 1,
    memory: "1GiB",
    timeoutSeconds: 540,
    retryConfig: { retryCount: 2 }
}, async () => {
    try {
        const backup = await backupService.runFullBackup({ uid: "scheduled", idempotencyKey: "scheduled" });
        const retention = await backupService.pruneOldBackups({ retentionDays: 30 });
        logger.info("Backup Sarpras terjadwal selesai.", {
            backupId: backup.backupId,
            totalDocuments: backup.totalDocuments,
            prunedFiles: retention.deletedFiles,
            retentionCutoff: retention.cutoffDate
        });
    } catch (error) {
        logger.error("Backup Sarpras terjadwal gagal.", error);
        throw error;
    }
});
