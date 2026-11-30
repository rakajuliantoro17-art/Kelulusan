/*
==========================================================
SARPRASIN v2.0 - Settings (khusus admin)
==========================================================
*/

import {
    createWithId, getById, getAll, create, getCurrentUser, COLLECTION, callFunction,
    summarizeBackup, restoreBackupData, encodeBackupValue
} from "../../../services/firebase/index.js";
import { initAdminPage, setText } from "../shared/admin-shell.js";

initAdminPage({
    key: "settings",
    title: "Settings",
    onReady: async ({ name, role }) => {
        setText("setName", name);
        setText("setRole", role);
        setText("setStatus", navigator.onLine ? "Online" : "Offline");

        const seed = (await import("../../data/seed-awal.json")).default;
        setText("impRooms", seed.rooms.length);
        setText("impAssets", seed.assets.length);
        document.getElementById("importPanel").hidden = false;

        document.getElementById("importBtn").addEventListener("click", () => runImport(seed));
        document.getElementById("backupBtn").addEventListener("click", () => exportBackup());
        document.getElementById("cloudBackupBtn").addEventListener("click", () => createCloudBackup());
        document.getElementById("cloudBackupListBtn").addEventListener("click", () => loadCloudBackups());
        document.getElementById("cloudRestoreBtn").addEventListener("click", () => restoreCloudBackup());
        document.getElementById("restoreFile").addEventListener("change", (event) => loadRestoreFile(event));
        document.getElementById("restoreBtn").addEventListener("click", () => restoreLocalBackup());

        const bld = (await import("../../data/seed-bangunan.json")).default;
        setText("impBld", bld.buildings.length);
        document.getElementById("importBldPanel").hidden = false;
        document.getElementById("importBldBtn").addEventListener("click", () => runBuildingImport(bld));
    }
});

async function runImport(seed) {
    const btn = document.getElementById("importBtn");
    const msg = document.getElementById("importMsg");
    if (!window.confirm(`Impor ${seed.rooms.length} ruangan dan ${seed.assets.length} barang sekarang?`)) return;

    btn.disabled = true;
    let added = 0;
    let skipped = 0;
    const now = new Date().toISOString();

    const put = async (collectionName, item) => {
        const { id, ...data } = item;
        const exists = (await getById(collectionName, id)).exists();
        if (exists) { skipped++; return; }
        await createWithId(collectionName, id, { ...data, createdAt: now, updatedAt: now });
        added++;
    };

    try {
        for (const room of seed.rooms) {
            msg.textContent = `Mengimpor ruangan ${room.namaRuang}...`;
            await put(COLLECTION.ROOMS, room);
        }
        for (const [i, asset] of seed.assets.entries()) {
            msg.textContent = `Mengimpor barang ${i + 1}/${seed.assets.length}...`;
            await put(COLLECTION.ASSETS, asset);
        }
        msg.textContent = `Selesai: ${added} data baru masuk, ${skipped} sudah ada (dilewati).`;
    } catch (error) {
        console.error(error);
        msg.textContent = `Berhenti di tengah jalan: ${error.message}. ${added} data sudah masuk. Cek Firestore Rules lalu ulangi (aman).`;
    } finally {
        btn.disabled = false;
    }
}

async function runBuildingImport(seed) {
    const btn = document.getElementById("importBldBtn");
    const msg = document.getElementById("importBldMsg");
    if (!window.confirm(`Impor ${seed.buildings.length} bangunan sekarang?`)) return;

    btn.disabled = true;
    let added = 0;
    let skipped = 0;
    const now = new Date().toISOString();

    try {
        for (const b of seed.buildings) {
            msg.textContent = `Mengimpor ${b.namaBangunan}...`;
            const { id, ...data } = b;
            if ((await getById(COLLECTION.BUILDINGS, id)).exists()) { skipped++; continue; }
            await createWithId(COLLECTION.BUILDINGS, id, { ...data, createdAt: now, updatedAt: now });
            added++;
        }
        msg.textContent = `Selesai: ${added} bangunan baru, ${skipped} sudah ada (dilewati).`;
    } catch (error) {
        console.error(error);
        msg.textContent = `Berhenti di tengah jalan: ${error.message}. ${added} bangunan sudah masuk. Ulangi (aman).`;
    } finally {
        btn.disabled = false;
    }
}

async function exportBackup() {
    const btn = document.getElementById("backupBtn");
    const msg = document.getElementById("backupMsg");
    const collectionNames = [
        COLLECTION.USERS, COLLECTION.ASSETS, COLLECTION.ROOMS, COLLECTION.MAINTENANCE,
        COLLECTION.REPORTS, COLLECTION.LOGS, COLLECTION.MASTER, COLLECTION.BUILDINGS,
        COLLECTION.PROCUREMENTS, COLLECTION.PUBLIC_SUMMARY
    ];
    if (!window.confirm("Backup berisi profil pengguna dan riwayat aktivitas. Pembacaan 10 koleksi tidak atomik lintas koleksi; ambil saat perubahan data dihentikan. File JSON diunduh ke perangkat ini dan tidak dikirim ke layanan lain. Simpan file di lokasi aman. Lanjutkan?")) return;
    btn.disabled = true;
    msg.textContent = "Membaca data Firestore untuk backup...";
    try {
        const collections = {};
        let total = 0;
        for (const name of collectionNames) {
            const snapshot = await getAll(name);
            collections[name] = snapshot.docs.map((item) => ({ id: item.id, data: encodeBackupValue(item.data()) }));
            total += collections[name].length;
            if (total > 50000) throw new Error("Backup lokal dibatasi hingga 50.000 dokumen agar dapat dipulihkan dari browser.");
            msg.textContent = `Membaca ${name}: ${collections[name].length} dokumen...`;
        }
        const backup = { schemaVersion: 2, exportedAt: new Date().toISOString(), collections };
        const serialized = JSON.stringify(backup, null, 2);
        const blob = new Blob([serialized], { type: "application/json;charset=utf-8" });
        if (blob.size > 50 * 1024 * 1024) {
            throw new Error("File backup lokal melebihi batas 50 MB untuk restore browser.");
        }
        await create(COLLECTION.LOGS, {
            action: "BACKUP_EXPORT",
            collection: "all-managed",
            documentId: null,
            user: getCurrentUser()?.uid || null,
            timestamp: new Date().toISOString(),
            changes: { totalDocuments: total, collections: collectionNames.length }
        });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = `sarprasin-backup-${new Date().toISOString().slice(0, 10)}.json`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        msg.textContent = `Backup berhasil diunduh: ${total} dokumen dari ${collectionNames.length} koleksi. Simpan di lokasi aman.`;
    } catch (error) {
        console.error("Gagal membuat backup Sarpras:", error);
        msg.textContent = error.message || "Backup gagal. Pastikan hak akses Firestore memadai dan coba lagi.";
    } finally {
        btn.disabled = false;
    }
}

let restoreDraft = null;

async function loadRestoreFile(event) {
    const file = event.target.files && event.target.files[0];
    const msg = document.getElementById("restoreMsg");
    const button = document.getElementById("restoreBtn");
    restoreDraft = null;
    button.disabled = true;
    if (!file) return;
    if (file.size > 50 * 1024 * 1024) {
        msg.textContent = "Ukuran file melebihi batas 50 MB.";
        event.target.value = "";
        return;
    }

    try {
        const parsed = JSON.parse(await file.text());
        const summary = summarizeBackup(parsed);
        restoreDraft = parsed;
        const details = Object.entries(summary.counts).map(([name, count]) => `${name}: ${count}`).join(", ");
        msg.textContent = `File valid (${summary.totalDocuments} dokumen). ${details}. File akan digabungkan ke data saat ini.`;
        button.disabled = false;
    } catch (error) {
        msg.textContent = error.message || "File backup tidak valid.";
        event.target.value = "";
    }
}

async function restoreLocalBackup() {
    const button = document.getElementById("restoreBtn");
    const msg = document.getElementById("restoreMsg");
    if (!restoreDraft) {
        msg.textContent = "Pilih dan periksa file backup JSON terlebih dahulu.";
        return;
    }
    const summary = summarizeBackup(restoreDraft);
    const accepted = window.confirm(
        `Pulihkan ${summary.totalDocuments} dokumen dari ${summary.collectionCount} koleksi? Profil dan role pengguna dari arsip juga dapat mengubah hak akses akun. Dokumen dengan ID sama akan ditimpa; dokumen yang tidak ada di file tetap disimpan. Log lama tidak ditimpa. Proses beberapa batch tidak atomik. Unduh backup data saat ini sebelum melanjutkan.`
    );
    if (!accepted) return;

    const actor = getCurrentUser()?.uid;
    if (!actor) {
        msg.textContent = "Sesi login berakhir. Masuk kembali sebelum memulihkan data.";
        return;
    }
    button.disabled = true;
    document.getElementById("backupBtn").disabled = true;
    msg.textContent = "Memulihkan dokumen...";
    try {
        const result = await restoreBackupData(restoreDraft, (progress) => {
            msg.textContent = `Memulihkan ${progress.collection}: ${progress.restoredDocuments}/${progress.totalDocuments} dokumen...`;
        });
        await create(COLLECTION.LOGS, {
            action: "BACKUP_JSON_RESTORE",
            collection: "all-managed",
            documentId: null,
            user: actor,
            timestamp: new Date().toISOString(),
            changes: {
                restoredDocuments: result.restoredDocuments,
                skippedExistingLogs: result.skippedExistingLogs,
                totalDocuments: result.totalDocuments
            }
        });
        msg.textContent = `Pemulihan selesai: ${result.restoredDocuments} dokumen ditulis. ${result.skippedExistingLogs} log yang sudah ada dilewati.`;
        restoreDraft = null;
        document.getElementById("restoreFile").value = "";
    } catch (error) {
        console.error("Gagal memulihkan backup JSON:", error);
        msg.textContent = `Pemulihan terhenti setelah sebagian batch mungkin sudah tersimpan: ${error.message || "gagal"}.`;
    } finally {
        button.disabled = !restoreDraft;
        document.getElementById("backupBtn").disabled = false;
    }
}

async function createCloudBackup() {
    const btn = document.getElementById("cloudBackupBtn");
    const msg = document.getElementById("cloudBackupMsg");
    if (!window.confirm("Backup cloud mencakup profil pengguna dan log aktivitas. Pembacaan koleksi berjalan bertahap dan tidak atomik; ambil saat perubahan data dihentikan. File disimpan di Firebase Storage. Function tidak membagikan public download URL. Pastikan kebijakan IAM bucket tidak memberi akses kepada allUsers atau allAuthenticatedUsers. Lanjutkan?")) return;

    btn.disabled = true;
    msg.textContent = "Membuat backup cloud terkompresi...";
    try {
        const result = await callFunction("createSarprasBackup", {}, { timeout: 600000 });
        msg.textContent = `Backup cloud selesai: ${result.totalDocuments} dokumen dari ${result.collectionCount} koleksi. ID: ${result.backupId}. Jalur Storage: ${result.objectPath}.`;
    } catch (error) {
        console.error("Gagal membuat backup cloud Sarpras:", error);
        msg.textContent = error.message || "Backup cloud gagal. Periksa konfigurasi Firebase Functions dan Storage.";
    } finally {
        btn.disabled = false;
    }
}

async function loadCloudBackups() {
    const button = document.getElementById("cloudBackupListBtn");
    const select = document.getElementById("cloudBackupSelect");
    const msg = document.getElementById("cloudRestoreMsg");
    button.disabled = true;
    msg.textContent = "Memuat daftar backup cloud...";
    try {
        const result = await callFunction("listSarprasBackups");
        const backups = Array.isArray(result.backups) ? result.backups : [];
        select.replaceChildren();
        for (const backup of backups) {
            const option = document.createElement("option");
            option.value = backup.backupId;
            option.textContent = `${backup.date} — ${backup.backupId}`;
            select.append(option);
        }
        document.getElementById("cloudRestoreBtn").disabled = backups.length === 0;
        msg.textContent = backups.length
            ? `${backups.length} arsip tersedia. Arsip yang lebih lama dari 30 hari mungkin sudah dihapus oleh retensi.`
            : "Belum ada arsip cloud yang tersedia.";
    } catch (error) {
        msg.textContent = error.message || "Daftar backup cloud gagal dimuat.";
    } finally {
        button.disabled = false;
    }
}

async function restoreCloudBackup() {
    const backupId = document.getElementById("cloudBackupSelect").value;
    const button = document.getElementById("cloudRestoreBtn");
    const msg = document.getElementById("cloudRestoreMsg");
    if (!backupId) {
        msg.textContent = "Pilih arsip cloud terlebih dahulu.";
        return;
    }
    const accepted = window.confirm(
        `Pulihkan arsip ${backupId}? Profil dan role pengguna dari arsip juga dapat mengubah hak akses akun. Dokumen ber-ID sama ditimpa, data lain tetap ada, dan log lama tidak ditimpa. Operasi berjalan dalam beberapa batch dan tidak atomik; sebagian data mungkin tersimpan jika terjadi kegagalan. Unduh backup data saat ini sebelum melanjutkan.`
    );
    if (!accepted) return;
    button.disabled = true;
    document.getElementById("cloudBackupListBtn").disabled = true;
    msg.textContent = `Memvalidasi arsip ${backupId}...`;
    try {
        const result = await callFunction("restoreSarprasBackup", { backupId }, { timeout: 600000 });
        msg.textContent = result.auditLogged
            ? `Restore selesai: ${result.restoredDocuments} dokumen ditulis; ${result.skippedExistingLogs} log lama dilewati.`
            : `Restore selesai: ${result.restoredDocuments} dokumen ditulis; ${result.skippedExistingLogs} log lama dilewati. Peringatan: catatan audit gagal disimpan.`;
    } catch (error) {
        msg.textContent = error.message || "Restore cloud gagal. Sebagian batch mungkin sudah tersimpan.";
    } finally {
        button.disabled = false;
        document.getElementById("cloudBackupListBtn").disabled = false;
    }
}
