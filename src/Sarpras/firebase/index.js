/*
==========================================================
SARPRASIN v2.0
Firebase Service Barrel + Helper Layer

File ini menggabungkan file-file raw Firebase SDK
(firebase.init/auth/firestore/storage.js) menjadi
fungsi siap-pakai yang dibutuhkan seluruh aplikasi.
==========================================================
*/

import { app } from "./firebase.init.js";
import { Timestamp, GeoPoint, DocumentReference, Bytes } from "firebase/firestore";

import {
    auth,
    signInWithEmailAndPassword,
    createUserWithEmailAndPassword,
    signOut,
    onAuthStateChanged,
    sendPasswordResetEmail
} from "./firebase.auth.js";

import {
    db,
    collection, doc, getDoc, getDocs, setDoc, addDoc, updateDoc, deleteDoc,
    query, where, orderBy, limit, writeBatch
} from "./firebase.firestore.js";

import {
    storage,
    ref, uploadBytes, uploadBytesResumable, getDownloadURL, deleteObject
} from "./firebase.storage.js";

import { callFunction } from "./firebase.functions.js";
export { createAuthAccount } from "./firebase.accounts.js";

import {
    trackEvent,
    EVENTS,
    initializeAnalytics
} from "./firebase.analytics.js";

export { app, auth, db, storage, trackEvent, EVENTS, initializeAnalytics, callFunction };


// ======================================================
// COLLECTION NAMES
// ======================================================

export const COLLECTION = {
    USERS: "users",
    ASSETS: "assets",
    ROOMS: "rooms",
    MAINTENANCE: "maintenance",
    REPORTS: "reports",
    LOGS: "logs",
    MASTER: "master",
    BUILDINGS: "buildings",
    PROCUREMENTS: "procurements",
    PUBLIC_SUMMARY: "publicSummary"
};


// ======================================================
// AUTH HELPERS
// ======================================================

export async function login(email, password) {
    const result = await signInWithEmailAndPassword(auth, email, password);
    return result.user;
}

export async function register(email, password) {
    const result = await createUserWithEmailAndPassword(auth, email, password);
    return result.user;
}

export async function logout() {
    return await signOut(auth);
}

export async function resetPassword(email) {
    return await sendPasswordResetEmail(auth, email);
}

export function getCurrentUser() {
    return auth.currentUser;
}

export function authListener(callback) {
    return onAuthStateChanged(auth, callback);
}


// ======================================================
// FIRESTORE HELPERS
// ======================================================

export async function getAll(collectionName) {
    return await getDocs(collection(db, collectionName));
}

export async function getById(collectionName, id) {
    return await getDoc(doc(db, collectionName, id));
}

export async function create(collectionName, data) {
    return await addDoc(collection(db, collectionName), data);
}

export async function createWithId(collectionName, id, data) {
    return await setDoc(doc(db, collectionName, id), data);
}

export async function update(collectionName, id, data) {
    return await updateDoc(doc(db, collectionName, id), data);
}

export async function updateMaintenance(id, data) {
    const actor = auth.currentUser?.uid;
    if (!actor) throw new Error("Sesi login berakhir. Masuk kembali sebelum memperbarui maintenance.");

    const now = new Date().toISOString();
    const batch = writeBatch(db);
    const { previousStatus, ...changes } = data;
    batch.update(doc(db, COLLECTION.MAINTENANCE, id), {
        ...changes,
        updatedAt: now,
        updatedBy: actor
    });
    batch.set(doc(collection(db, COLLECTION.LOGS)), {
        action: "MAINTENANCE_UPDATE",
        collection: COLLECTION.MAINTENANCE,
        documentId: id,
        user: actor,
        timestamp: now,
        changes: { status: { from: previousStatus ?? null, to: changes.status } }
    });
    await batch.commit();
}

export async function remove(collectionName, id) {
    const actor = auth.currentUser?.uid;
    if (!actor) throw new Error("Sesi login berakhir. Masuk kembali sebelum mengarsipkan data.");

    const now = new Date().toISOString();
    const changes = {
        deleted: true,
        deletedAt: now,
        deletedBy: actor,
        updatedAt: now,
        updatedBy: actor
    };
    if (collectionName === COLLECTION.USERS) changes.status = "nonaktif";

    const batch = writeBatch(db);
    batch.update(doc(db, collectionName, id), changes);
    batch.set(doc(collection(db, COLLECTION.LOGS)), {
        action: "SOFT_DELETE",
        collection: collectionName,
        documentId: id,
        user: actor,
        timestamp: now,
        changes: { deleted: true }
    });
    await batch.commit();
}

export async function restore(collectionName, id) {
    const actor = auth.currentUser?.uid;
    if (!actor) throw new Error("Sesi login berakhir. Masuk kembali sebelum memulihkan data.");

    const now = new Date().toISOString();
    const changes = {
        deleted: false,
        deletedAt: null,
        deletedBy: null,
        updatedAt: now,
        updatedBy: actor
    };
    if (collectionName === COLLECTION.USERS) changes.status = "aktif";

    const batch = writeBatch(db);
    batch.update(doc(db, collectionName, id), changes);
    batch.set(doc(collection(db, COLLECTION.LOGS)), {
        action: "RESTORE",
        collection: collectionName,
        documentId: id,
        user: actor,
        timestamp: now,
        changes: { deleted: false }
    });
    await batch.commit();
}

export async function getWhere(collectionName, field, operator, value) {
    const q = query(collection(db, collectionName), where(field, operator, value));
    return await getDocs(q);
}

export async function getArchived(collectionName) {
    const q = query(collection(db, collectionName), where("deleted", "==", true));
    const snapshot = await getDocs(q);
    return snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
}

export async function getOrdered(collectionName, field, direction = "asc") {
    const q = query(collection(db, collectionName), orderBy(field, direction));
    return await getDocs(q);
}

export async function getLimited(collectionName, max) {
    const q = query(collection(db, collectionName), limit(max));
    return await getDocs(q);
}


// ======================================================
// STORAGE HELPERS
// ======================================================

export async function uploadFile(path, file) {
    const fileRef = ref(storage, path);
    await uploadBytes(fileRef, file);
    return await getDownloadURL(fileRef);
}

export function uploadFileWithProgress(path, file, onProgress, onComplete, onError) {
    const fileRef = ref(storage, path);
    const task = uploadBytesResumable(fileRef, file);

    task.on(
        "state_changed",
        (snapshot) => {
            const percent = (snapshot.bytesTransferred / snapshot.totalBytes) * 100;
            if (onProgress) onProgress(percent);
        },
        (error) => {
            if (onError) onError(error);
        },
        async () => {
            const url = await getDownloadURL(task.snapshot.ref);
            if (onComplete) onComplete(url);
        }
    );

    return task;
}

export async function deleteFile(path) {
    return await deleteObject(ref(storage, path));
}


const BACKUP_COLLECTIONS = Object.freeze(Object.values(COLLECTION));

export function encodeBackupValue(value) {
    if (value instanceof Timestamp) {
        return { $sarprasBackupType: "timestamp", seconds: value.seconds, nanoseconds: value.nanoseconds };
    }
    if (value instanceof GeoPoint) {
        return { $sarprasBackupType: "geopoint", latitude: value.latitude, longitude: value.longitude };
    }
    if (value instanceof DocumentReference) {
        return { $sarprasBackupType: "reference", path: value.path };
    }
    if (value instanceof Bytes) {
        return { $sarprasBackupType: "bytes", base64: value.toBase64() };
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

function decodeBackupValue(value) {
    if (Array.isArray(value)) return value.map(decodeBackupValue);
    if (!value || typeof value !== "object") return value;

    const markerKeys = Object.keys(value);
    if (value.$sarprasBackupType === "timestamp" && markerKeys.length === 3) {
        if (!Number.isInteger(value.seconds) || !Number.isInteger(value.nanoseconds) ||
            value.nanoseconds < 0 || value.nanoseconds >= 1_000_000_000) {
            throw new Error("Timestamp pada file backup tidak valid.");
        }
        return new Timestamp(value.seconds, value.nanoseconds);
    }
    if (value.$sarprasBackupType === "geopoint" && markerKeys.length === 3) {
        return new GeoPoint(value.latitude, value.longitude);
    }
    if (value.$sarprasBackupType === "reference" && markerKeys.length === 2) {
        const path = String(value.path || "");
        if (!path || path.split("/").some((part) => !part)) {
            throw new Error("Referensi dokumen pada backup tidak valid.");
        }
        return doc(db, path);
    }
    if (value.$sarprasBackupType === "bytes" && markerKeys.length === 2 &&
        typeof value.base64 === "string" && /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value.base64)) {
        return Bytes.fromBase64String(value.base64);
    }

    // Mendukung file JSON v1 yang pernah menserialisasi Timestamp Firestore apa adanya.
    const keys = Object.keys(value);
    if (keys.length === 2 && Number.isInteger(value._seconds) && Number.isInteger(value._nanoseconds)) {
        return new Timestamp(value._seconds, value._nanoseconds);
    }

    if (Object.hasOwn(value, "$sarprasBackupType")) {
        if (value.$sarprasBackupType === "object" && markerKeys.length === 2 &&
            value.value && typeof value.value === "object" && !Array.isArray(value.value)) {
            return decodeBackupValue(value.value);
        }
        throw new Error("Nilai bertipe pada file backup tidak valid.");
    }
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, decodeBackupValue(item)]));
}

export function summarizeBackup(backup) {
    if (!backup || ![1, 2].includes(backup.schemaVersion) || !backup.collections || typeof backup.collections !== "object") {
        throw new Error("Format file backup tidak didukung.");
    }
    const names = Object.keys(backup.collections);
    if (names.length !== BACKUP_COLLECTIONS.length || names.some((name) => !BACKUP_COLLECTIONS.includes(name))) {
        throw new Error("File harus memuat seluruh 10 koleksi Sarpras.");
    }

    const counts = {};
    let totalDocuments = 0;
    for (const name of BACKUP_COLLECTIONS) {
        const documents = backup.collections[name];
        if (!Array.isArray(documents)) throw new Error(`Daftar dokumen ${name} tidak valid.`);
        const ids = new Set();
        for (const item of documents) {
            if (!item || typeof item.id !== "string" || !item.id || item.id.includes("/") ||
                !item.data || typeof item.data !== "object" || Array.isArray(item.data)) {
                throw new Error(`Dokumen dalam koleksi ${name} tidak valid.`);
            }
            if (ids.has(item.id)) throw new Error(`ID dokumen ganda di koleksi ${name}.`);
            ids.add(item.id);
        }
        counts[name] = documents.length;
        totalDocuments += documents.length;
        if (totalDocuments > 50000) throw new Error("Backup melebihi batas 50.000 dokumen untuk pemulihan dari browser.");
    }
    return { counts, totalDocuments, collectionCount: BACKUP_COLLECTIONS.length };
}

export async function restoreBackupData(backup, onProgress = () => {}) {
    const summary = summarizeBackup(backup);
    let restoredDocuments = 0;
    let skippedExistingLogs = 0;
    const batchLimit = 400;

    for (const name of BACKUP_COLLECTIONS) {
        const documents = backup.collections[name];
        for (let offset = 0; offset < documents.length; offset += batchLimit) {
            const batch = writeBatch(db);
            const chunk = documents.slice(offset, offset + batchLimit);
            let writes = 0;

            for (const item of chunk) {
                const reference = doc(db, name, item.id);
                if (name === COLLECTION.LOGS && (await getDoc(reference)).exists()) {
                    skippedExistingLogs++;
                    continue;
                }
                batch.set(reference, decodeBackupValue(item.data));
                writes++;
            }

            if (writes) await batch.commit();
            restoredDocuments += writes;
            onProgress({ collection: name, restoredDocuments, totalDocuments: summary.totalDocuments });
        }
    }
    return { ...summary, restoredDocuments, skippedExistingLogs };
}
