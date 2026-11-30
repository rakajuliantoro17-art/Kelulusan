/*******************************************************
 * Sarprasin v2.0
 * Scheduler Engine
 *******************************************************/

/* =====================================================
   CREATE DAILY BACKUP TRIGGER
===================================================== */

function createDailyBackupTrigger() {
  const message = "Backup terjadwal belum tersedia. Backup Apps Script belum terhubung ke Firebase.";
  logWarning("Scheduler", message);
  SpreadsheetApp.getUi().alert(message);
}

/* =====================================================
   CREATE VALIDATION TRIGGER
===================================================== */

function createValidationTrigger() {

  deleteTriggerByHandler("validateDatabase");

  ScriptApp.newTrigger("validateDatabase")
    .timeBased()
    .everyDays(1)
    .atHour(2)
    .create();

  logSuccess(
    "Scheduler",
    "Validation Trigger dibuat."
  );

}

/* =====================================================
   CREATE REPORT TRIGGER
===================================================== */

function createReportTrigger() {

  deleteTriggerByHandler("generateSummaryReport");

  ScriptApp.newTrigger("generateSummaryReport")
    .timeBased()
    .everyDays(1)
    .atHour(6)
    .create();

  logSuccess(
    "Scheduler",
    "Report Trigger dibuat."
  );

}

/* =====================================================
   CREATE ALL
===================================================== */

function createAllTriggers() {
  SpreadsheetApp.getUi().alert(
    "Trigger otomatis belum diaktifkan. Validasi dan laporan Apps Script masih bekerja pada spreadsheet aktif; backup cloud belum tersedia."
  );
}

/* =====================================================
   DELETE ALL
===================================================== */

function deleteAllTriggers() {

  const triggers = ScriptApp.getProjectTriggers();

  triggers.forEach(trigger => {

    ScriptApp.deleteTrigger(trigger);

  });

  logWarning(
    "Scheduler",
    "Semua trigger dihapus."
  );

}

/* =====================================================
   DELETE BY FUNCTION
===================================================== */

function deleteTriggerByHandler(handler) {

  const triggers = ScriptApp.getProjectTriggers();

  triggers.forEach(trigger => {

    if (trigger.getHandlerFunction() === handler) {

      ScriptApp.deleteTrigger(trigger);

    }

  });

}

/* =====================================================
   LIST TRIGGERS
===================================================== */

function listTriggers() {

  const triggers = ScriptApp.getProjectTriggers();

  let result = "";

  triggers.forEach(trigger => {

    result +=
      trigger.getHandlerFunction() +
      "\n";

  });

  SpreadsheetApp.getUi().alert(
    result || "Tidak ada trigger."
  );

}
