/******************************************************
 * Sarprasin v2.0
 * Backup Engine
 * Firebase → Spreadsheet
 ******************************************************/

/* =====================================================
   MENU
===================================================== */

function onOpen() {

  SpreadsheetApp.getUi()
    .createMenu("Sarprasin")
    .addItem("Backup Sekarang", "backupNow")
    .addItem("Restore Data", "restoreData")
    .addSeparator()
    .addItem("Status Backup", "backupStatus")
    .addToUi();

}

/* =====================================================
   BACKUP MANUAL
===================================================== */

function backupNow() {
  SpreadsheetApp.getUi().alert(
    "Backup data belum dijalankan. Menu Apps Script ini hanya template log dan belum terhubung ke Firebase. Gunakan ekspor backup JSON dari Settings SARPRASIN."
  );
}

/* =====================================================
   RESTORE
===================================================== */

function restoreData() {

  SpreadsheetApp.getUi().alert(
    "Restore akan tersedia setelah integrasi Firebase selesai."
  );

}

/* =====================================================
   STATUS
===================================================== */

function backupStatus(){

  SpreadsheetApp.getUi().alert(
    "Backup otomatis belum aktif. Menu Apps Script ini belum membuat salinan data Firebase."
  );

}

