/******************************************************
 * Sarprasin v2.0
 * Backup Engine
 * Firebase → Spreadsheet
 ******************************************************/

/* =====================================================
   MENU
===================================================== */

/* =====================================================
   BACKUP MANUAL
===================================================== */

function backupNow() {
  SpreadsheetApp.getUi().alert(
    "Backup data belum dijalankan. Menu Apps Script ini hanya template log dan belum terhubung ke Firebase. Gunakan ekspor backup JSON dari Settings SARPRASIN."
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

