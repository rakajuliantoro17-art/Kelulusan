/*******************************************************
 * Sarprasin v2.0
 * Restore Engine
 * Spreadsheet → Firebase
 *******************************************************/

const RESTORE_SHEET = "Data Aset";

/* =====================================================
   START RESTORE
===================================================== */

function restoreData() {
  const message = "Restore belum dijalankan. Integrasi Firebase belum dikonfigurasi; gunakan Arsip Data di SARPRASIN untuk pemulihan dokumen.";
  logWarning("Restore", message);
  SpreadsheetApp.getUi().alert(message);
}

/* =====================================================
   MAPPING
===================================================== */

function mapRestoreAsset(headers,row){

  const get=(name)=>{

    const index=headers.indexOf(name);

    return index>=0 ? row[index] : "";

  };

  return{

    kodeBarang:get("Kode Barang") || get("Kode"),

    namaBarang:get("Nama Barang"),

    kodeRuang:get("Lokasi"),

    kodeKondisi:get("Status"),

    tahun:Number(get("Tahun"))||0,

    kodeSumber:get("Sumber Dana"),

    nilai:Number(get("Nilai"))||0,

    foto:get("Foto")

  };

}
