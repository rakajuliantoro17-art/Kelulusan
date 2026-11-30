/*******************************************************
 * =====================================================
 * Sarprasin v2.0
 * Google Apps Script Bootstrap
 * -----------------------------------------------------
 * Fungsi:
 * - Entry Point
 * - Menu Spreadsheet
 * - Health Check
 * - Konfigurasi Awal
 *
 * Database Utama : Firebase Firestore
 * Backup         : Google Spreadsheet
 * Storage        : Firebase Storage
 * Frontend       : Vercel
 * =====================================================
 *******************************************************/

/* =====================================================
   PROJECT INFO
===================================================== */

const APP_NAME = "Sarprasin";
const APP_VERSION = "2.0.0";
const APP_STATUS = "Development — Apps Script integrations are not configured.";

/* =====================================================
   ON OPEN
===================================================== */

function getActiveSarprasSpreadsheet() {
  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  if (!spreadsheet) throw new Error("Buka dari spreadsheet Sarpras yang terhubung.");
  return spreadsheet;
}

function ensureSheet(ss, name, header) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.appendRow(header);
    sheet.getRange(1, 1, 1, header.length).setFontWeight("bold");
  }
  return sheet;
}

function onOpen() {

  SpreadsheetApp.getUi()
    .createMenu("📦 Sarprasin")
    .addItem("Status Sistem", "showSystemStatus")
    .addSeparator()
    .addItem("Backup Sekarang", "backupNow")
    .addItem("Restore Data", "restoreData")
    .addSeparator()
    .addItem("Validasi Database", "validateDatabase")
    .addItem("Migrasi Spreadsheet → Firebase", "startMigration")
    .addSeparator()
    .addItem("Tentang Sarprasin", "aboutSystem")
    .addToUi();

}

/* =====================================================
   STATUS SISTEM
===================================================== */

function showSystemStatus() {

  const ui = SpreadsheetApp.getUi();

  ui.alert(
      APP_NAME,
      "Versi : " + APP_VERSION +
      "\nStatus : " + APP_STATUS +
      "\nDatabase : Firestore (Apps Script sync belum aktif)" +
      "\nBackup : JSON lokal dari Settings SARPRASIN; backup cloud belum aktif",
      ui.ButtonSet.OK
  );

}

/* =====================================================
   ABOUT
===================================================== */

function aboutSystem() {

  SpreadsheetApp.getUi().alert(
      "Sarprasin v2.0\n" +
      "Smart School Asset Management Platform\n\n" +
      "SMAN 1 Sooko Mojokerto"
  );

}

/* =====================================================
   HEALTH CHECK
===================================================== */

function healthCheck() {
  return {
    status: "OK_WITH_LIMITATIONS",
    integrations: { firebaseSync: "not_configured", cloudBackup: "not_configured" },
    app: APP_NAME,
    version: APP_VERSION,
    timestamp: new Date()
  };
}
