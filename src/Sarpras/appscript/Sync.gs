/*******************************************************
 * Sarprasin v2.0
 * Synchronization Engine
 *******************************************************/

/* =====================================================
   START SYNC
===================================================== */

function syncNow() {
  const message = "Sinkronisasi belum berjalan. Integrasi Firebase–Spreadsheet memerlukan endpoint dan otorisasi yang belum dikonfigurasi.";
  logInfo("Sync", message);
  SpreadsheetApp.getUi().alert(message);
}

/* =====================================================
   CHECK LAST SYNC
===================================================== */

function getLastSyncTime() {

  const props = PropertiesService.getScriptProperties();

  return props.getProperty("LAST_SYNC") || "-";

}

/* =====================================================
   UPDATE LAST SYNC
===================================================== */

function updateLastSyncTime() {

  PropertiesService
    .getScriptProperties()
    .setProperty(
      "LAST_SYNC",
      new Date().toISOString()
    );

}

/* =====================================================
   SYNC STATUS
===================================================== */

function syncStatus() {

  SpreadsheetApp.getUi().alert(

    "Sinkronisasi terakhir\n\n" +

    getLastSyncTime()

  );

}
