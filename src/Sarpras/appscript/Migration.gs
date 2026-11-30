/*******************************************************
 * Sarprasin v2.0
 * Migration Engine
 * Spreadsheet → Firebase
 *******************************************************/

const ASSET_SHEET = "Data Aset";

/* =====================================================
   START MIGRATION
===================================================== */

function startMigration() {
  const message = "Migrasi belum dijalankan. Integrasi Firebase perlu endpoint dan otorisasi yang belum dikonfigurasi.";
  logWarning("Migration", message);
  SpreadsheetApp.getUi().alert(message);
}

/* =====================================================
   MAPPING DATA
===================================================== */

function mapAsset(headers, row) {

  const get = (name) => {

    const index = headers.indexOf(name);

    return index >= 0 ? row[index] : "";

  };

  return {

    kodeBarang: get("Kode Barang") || get("Kode"),

    namaBarang: get("Nama Barang"),

    kodeRuang: get("Lokasi"),

    kodeKondisi: get("Status"),

    tahun: Number(get("Tahun")) || null,

    kodeSumber: get("Sumber Dana"),

    nilai: Number(get("Nilai")) || 0,

    foto: get("Foto"),

    migratedAt: new Date()

  };

}
