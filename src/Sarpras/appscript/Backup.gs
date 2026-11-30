/******************************************************
 * Sarprasin v2.0
 * Backup Engine
 * Firebase → Spreadsheet
 ******************************************************/

const SPREADSHEET_ID = "1cxA1-pkhP772dI8pSVqWC0o8p-mPFsnLUEli5xZk8as";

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

/* =====================================================
   UTIL
===================================================== */

function ensureSheet(ss,name,header){

  let sh=ss.getSheetByName(name);

  if(!sh){

      sh=ss.insertSheet(name);

      sh.appendRow(header);

      sh.getRange(1,1,1,header.length)
        .setFontWeight("bold");

  }

  return sh;

}
